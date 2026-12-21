// Run with Node.js. Synthetic data only. No HA connection or equipment commands.
const {advise} = require("../dist/gridbalance-ha.js");
const now = Date.parse("2026-01-10T04:05:00Z");
const config = {
  capacity_kwh:12, max_ev_a:16, max_dc_w:2500, line_a:25,
  grid_w:5000, target_pct:85, grid_v:230, battery_v:50,
  load_basis:"included", invert_battery:true
};
const states = {};
for (const [name, value, unit] of [
  ["grid",3.61,"kW"], ["car",1840,"W"], ["load",2600,"W"],
  ["battery",-940,"W"], ["soc",48,"%"]
]) {
  const id = "sensor.example_" + name;
  config[name] = id;
  states[id] = {state:String(value), attributes:{unit_of_measurement:unit},
                last_updated:new Date(now).toISOString()};
}
console.table(["auto","ev","battery"].map(priority => {
  const p = advise({...config, night_priority:priority}, states, now, "UTC");
  if (p.stop) return {priority, stopped:p.stop, field:p.key};
  return {priority, ev_A_AC:p.amps, battery_A_DC:p.dcA,
          estimated_grid_W:Math.round(p.projected), target_at_risk:p.risk, reason:p.reason};
}));
