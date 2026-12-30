"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {simulate, csv, stepSeconds} = require("../gridbalance.js");

test("exact room for 6 A at 230 V keeps the car going, one watt less does not", () => {
  for (const priority of ["ev", "battery", "auto"]) {
    const config = {profile: "steady", priority, limitW: 4000, houseW: 2620};
    const run = simulate(config);
    assert.deepEqual(run.samples.slice(0, 4).map(s => s.evA), [0, 0, 0, 6]);
    assert.ok(run.samples.every(s => s.dcA === 0));
    assert.equal(run.peakW, 4000);
    const paused = simulate({...config, houseW: 2621});
    assert.equal(paused.evKWh, 0);
    assert.equal(paused.storedKWh, 0);
    assert.ok(simulate({...config, houseW:2621,enabled:false}).storedKWh>0);
  }
});

test("EV authorisation stays off even when there is headroom", () => {
  const run = simulate({enabled: false});
  assert.equal(run.evKWh, 0);
  assert.ok(run.storedKWh > 0);
});

test("house demand above target remains visible without controllable loads", () => {
  const run = simulate({profile:"steady", limitW: 3000, houseW: 3500});
  assert.equal(run.peakW, 3500);
  assert.equal(run.houseOverSeconds, run.duration);
  assert.ok(run.samples.every(s => s.reason === "over" && !s.evA && !s.dcA));
});

test("both loads stop when telemetry is missing and the car restarts at 6 A", () => {
  const {samples:r} = simulate({profile: "outage"});
  const gap = r.filter(s => !s.valid);
  assert.equal(gap.length * stepSeconds, 1260);
  assert.ok(gap.every(s => !s.evA && !s.dcA));
  const recovered = r.filter(s => s.t > gap.at(-1).t);
  assert.deepEqual(recovered.slice(0,4).map(s => s.evA), [0,0,0,6]);
});

test("reserve confirmation freezes increases and preserves energy above the goal", () => {
  const run = simulate({startPct: 90, targetPct: 70});
  assert.equal(run.reachedAt, 0);
  assert.equal(run.finalPct, 90);
  assert.ok(run.samples.every(s => !s.dcA));
  assert.equal(run.samples.filter(s => s.pending).length, 6);
  assert.ok(run.samples.every(s => !s.pending || s.evA === 0));
  assert.ok(run.evKWh > 0);
});

test("after a mid-session target, DC stops and the car waits for acknowledgement", () => {
  const {reachedAt, samples} = simulate({priority: "battery"});
  assert.ok(reachedAt > 0);
  const i = reachedAt / stepSeconds;
  assert.ok(samples[i-1].dcA > 0);
  assert.ok(samples.slice(i).every(s => s.dcA === 0));
  assert.ok(samples.slice(i, i+6).every(s => s.pending && s.evA <= samples[i-1].evA));
  assert.equal(samples[i+6].pending, false);
});

test("a sustained spike makes automatic mode reduce DC and then rebuild its share", () => {
  const at = t => samples[t / stepSeconds];
  const {samples} = simulate();
  assert.ok(at(11330).dcA > 0);
  assert.deepEqual([at(11340).houseW, at(11340).dcA, at(11340).evA], [3850,0,9]);
  assert.equal(at(11350).evA, 6);
  assert.equal(at(11390).dcA, 5);
  assert.equal(at(11390).evA, 6);
});

test("the three dispatch policies have distinct results", () => {
  const auto = simulate(), car = simulate({priority: "ev"}), home = simulate({priority:"battery"});
  assert.ok(car.evKWh > auto.evKWh && car.evKWh > home.evKWh);
  assert.equal(car.reachedAt, null);
  assert.ok(home.reachedAt < auto.reachedAt);
  assert.equal(simulate({hours: 1, capacityKWh: 50, targetPct: 100}).reachedAt, null);
});

test("an hour of single-phase input integrates over the active seconds only", () => {
  const car = simulate({hours: 1, maxDC: 0, maxEV: 6, profile:"steady"});
  // 3,570 seconds at 1,380 W, following three ten-second start checks
  assert.ok(Math.abs(car.evKWh - 1.3685) < 1e-9);
  const bat = simulate({hours: 1, enabled:false, maxDC:5, voltageDC:50, profile:"steady"});
  assert.ok(Math.abs(bat.storedKWh - 0.223125) < 1e-9);
  assert.ok(Math.abs(bat.peakW - 915.9574468085) < 1e-8);
});

test("CSV has one row per sample, elapsed times, units and no device fields", () => {
  const rows = csv(simulate({hours:1})).trim().split("\r\n");
  assert.equal(rows.length, 361);
  assert.equal(rows[0], "elapsed_s,house_w,ev_a_ac,battery_a_dc,ev_w,battery_grid_w,grid_w,soc_pct_end,valid,reserve_pending,reason");
  assert.equal(rows[1], "0,650,0,0,0,0.00,650.00,30.000,1,0,wait");
  assert.equal(rows.at(-1).split(",")[0], "3590");
  assert.ok(rows.every(row => row.split(",").length === 11));
});

test("reject values outside the supported model", () => {
  for (const invalid of [{limitW:NaN}, {limitW:"6000"}, {maxDC:8}, {maxEV:5},
    {hours:0}, {enabled:1}, {voltageDC:0}, {startPct:101}, {targetPct:-1},
    {profile:"raw"}, {priority:"random"}, {extra:"arbitrary"}]) {
    assert.throws(() => simulate(invalid));
  }
});

test("324 synthetic combinations stay within the controllable budget and current limits", () => {
  let runs = 0;
  for (const priority of ["ev","battery","auto"])
  for (const profile of ["steady","peaks","outage"])
  for (const limitW of [2000,5250,12000])
  for (const houseW of [0,850,4050,8700])
  for (const voltageAC of [200,230,250]) {
    const {samples} = simulate({priority,profile,limitW,houseW,voltageAC,hours:2,maxDC:65,maxEV:27});
    let last = {dcA:0, evA:0, soc:30};
    for (const s of samples) {
      assert.ok(s.gridW <= Math.max(limitW, s.houseW) + 1e-8);
      assert.ok(s.soc >= last.soc && s.soc <= 100);
      assert.ok(s.evA === 0 || (s.evA >= 6 && s.evA <= 27 && Number.isInteger(s.evA)));
      assert.ok(s.dcA >= 0 && s.dcA <= 65 && s.dcA % 5 === 0);
      assert.ok(s.evA <= last.evA || s.dcA <= last.dcA);
      assert.ok(s.evA <= (last.evA ? last.evA + 1 : 6));
      assert.ok(s.dcA <= last.dcA + 5);
      last = s;
    }
    runs++;
  }
  assert.equal(runs, 324);
});
