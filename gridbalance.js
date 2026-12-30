/* GridBalance HA 0.5.1 | MIT | Offline, single-phase model. */
"use strict";

const GridBalance = (() => {
  const DT = 10; // seconds per step
  const CONVERSION = 0.94;
  const STORAGE = 0.90;
  const MIN_EV = 6;
  const DC_STEP = 5;
  const defaults = Object.freeze({
    profile: "peaks", priority: "auto", limitW: 6000, houseW: 650,
    startPct: 30, targetPct: 80, capacityKWh: 12, hours: 7,
    voltageAC: 230, voltageDC: 52, maxEV: 24, maxDC: 50, enabled: true
  });
  const bounds = {
    limitW: [2000, 12000], houseW: [0, 12000], startPct: [0, 100],
    targetPct: [0, 100], capacityKWh: [1, 50], hours: [1, 12],
    voltageAC: [200, 250], voltageDC: [40, 60], maxEV: [6, 32], maxDC: [0, 100]
  };

  function settings(options) {
    for (const key of Object.keys(options)) {
      if (!Object.hasOwn(defaults, key)) throw new TypeError("Unknown option");
    }
    const c = { ...defaults, ...options };
    for (const [key, [min, max]] of Object.entries(bounds)) {
      if (!Number.isInteger(c[key]) || c[key] < min || c[key] > max) {
        throw new RangeError(key);
      }
    }
    if (c.maxDC % DC_STEP !== 0 || typeof c.enabled !== "boolean" ||
        !["auto", "ev", "battery"].includes(c.priority) ||
        !["steady", "peaks", "outage"].includes(c.profile)) {
      throw new RangeError("Invalid mode or current step");
    }
    return c;
  }

  // Entirely synthetic workloads. The house load excludes both chargers.
  function workload(c, elapsed, duration) {
    const f = elapsed / duration;
    let extra = 0;
    if (c.profile === "peaks") {
      if (f >= 0.18 && f < 0.28) extra = 1400;
      if (f >= 0.45 && f < 0.54) extra = 3200;
      if (f >= 0.73 && f < 0.79) extra = 1800;
    }
    return { houseW: c.houseW + extra, valid: c.profile !== "outage" || f < 0.4 || f >= 0.45 };
  }

  function split(c, houseW, storedWh, secondsLeft, prev) {
    const budget = Math.max(0, c.limitW - houseW);
    const stepW = DC_STEP * c.voltageDC / CONVERSION;
    const floor = c.enabled && budget >= MIN_EV * c.voltageAC ? MIN_EV : 0;
    if (c.enabled && !floor) return { evA: 0, dcA: 0 };
    const deficit = c.capacityKWh * 10 * c.targetPct - storedWh;
    const maxSteps = deficit > 1e-8 ? c.maxDC / DC_STEP : 0;
    const required = Math.ceil(deficit * 3600 / (STORAGE * secondsLeft * DC_STEP * c.voltageDC));
    let reserve = Math.max(0, Math.min(required, maxSteps));
    if (c.priority === "ev") reserve = 0;
    if (c.priority === "battery" || !floor) reserve = maxSteps;

    // On a demand spike, trim battery charging first in automatic mode.
    let keep = floor;
    const priorDemand = prev.evA * c.voltageAC + prev.dcA * c.voltageDC / CONVERSION;
    if (floor && c.priority === "auto" && priorDemand > budget) {
      keep = Math.max(floor, Math.min(prev.evA, Math.floor(budget / c.voltageAC)));
    }
    const free = budget - keep * c.voltageAC;
    let steps = Math.min(reserve, Math.floor(free / stepW));
    const evA = floor ? Math.min(c.maxEV, keep + Math.floor((free - steps * stepW) / c.voltageAC)) : 0;
    if (c.priority === "ev" || !evA) {
      steps = Math.min(maxSteps, Math.floor((budget - evA * c.voltageAC) / stepW));
    }
    return { evA, dcA: steps * DC_STEP };
  }

  // Reductions are immediate. Increases are staggered and need stable readings.
  function advance(c, prev, target, valid, pending, stable, paused) {
    if (!valid) return { evA: 0, dcA: 0, reason: "outage" };
    const next = { evA: Math.min(prev.evA, target.evA), dcA: Math.min(prev.dcA, target.dcA) };
    if (pending) return { ...next, reason: "reserve" };
    if (next.evA < prev.evA || next.dcA < prev.dcA) return { ...next, reason: "reduce" };
    const canStart = !prev.evA && target.evA >= MIN_EV;
    if (canStart && stable >= 30 && paused >= 60) {
      return { ...next, evA: MIN_EV, reason: "start" };
    }
    if (target.evA > prev.evA || target.dcA > prev.dcA) {
      if (stable < 30 || canStart) return { ...next, reason: "wait" };
      if (target.dcA > prev.dcA && (c.priority !== "ev" || target.evA === prev.evA)) {
        return { ...next, dcA: prev.dcA + DC_STEP, reason: "charge" };
      }
      return { ...next, evA: prev.evA + 1, reason: "charge" };
    }
    if (c.enabled && !target.evA) return { ...next, reason: "pause" };
    return { ...next, reason: "steady" };
  }

  function simulate(options = {}) {
    const c = settings(options);
    const duration = c.hours * 3600;
    const initialWh = c.capacityKWh * 10 * c.startPct;
    const targetWh = c.capacityKWh * 10 * c.targetPct;
    const samples = [];
    let storedWh = initialWh;
    let evWh = 0, peakW = 0, houseOverSeconds = 0;
    let prev = { evA: 0, dcA: 0 }, stable = 0, paused = 60;
    let reachedAt = initialWh >= targetWh ? 0 : null;

    for (let t = 0; t < duration; t += DT) {
      const {houseW, valid} = workload(c, t, duration);
      if (samples.length && samples.at(-1).houseW !== houseW) stable = 0;
      const target = split(c, houseW, storedWh, duration - t, prev);
      // A one-minute acknowledgement window models the reserve interlock.
      const pending = reachedAt !== null && t - reachedAt < 60;
      const next = advance(c, prev, target, valid, pending, stable, paused);
      const {evA, dcA, reason} = next;
      const evW = evA * c.voltageAC;
      const batteryW = dcA * c.voltageDC / CONVERSION;
      const gridW = houseW + evW + batteryW;
      evWh += evW * DT / 3600;
      storedWh = Math.min(c.capacityKWh * 1000, storedWh + dcA * c.voltageDC * STORAGE * DT / 3600);
      if (reachedAt === null && storedWh >= targetWh - 1e-8) reachedAt = t + DT;
      if (houseW > c.limitW) houseOverSeconds += DT;
      peakW = Math.max(peakW, gridW);
      samples.push({ t, houseW, valid, pending, evA, dcA, evW, batteryW, gridW,
        soc: storedWh / (c.capacityKWh * 10), reason: houseW > c.limitW ? "over" : reason });
      stable = valid && !pending && evA === prev.evA && dcA === prev.dcA ? stable + DT : 0;
      paused = evA ? 0 : paused + DT;
      prev = next;
    }
    return {
      samples, duration, peakW, houseOverSeconds, reachedAt, evKWh: evWh / 1000,
      storedKWh: (storedWh - initialWh) / 1000, finalPct: storedWh / (c.capacityKWh * 10)
    };
  }

  function csv(result) {
    const lines = ["elapsed_s,house_w,ev_a_ac,battery_a_dc,ev_w,battery_grid_w,grid_w,soc_pct_end,valid,reserve_pending,reason"];
    for (const s of result.samples) {
      lines.push([s.t, s.houseW, s.evA, s.dcA, s.evW, s.batteryW.toFixed(2), s.gridW.toFixed(2),
        s.soc.toFixed(3), Number(s.valid), Number(s.pending), s.reason].join(","));
    }
    return lines.join("\r\n") + "\r\n";
  }

  return Object.freeze({ defaults, simulate, csv, stepSeconds: DT });
})();

if (typeof module !== "undefined") module.exports = GridBalance;
