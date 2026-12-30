# Model and reproducible experiments

GridBalance HA v0.5.1 applies a deterministic policy to a sequence of ten-second intervals. All examples start at elapsed time zero. The same JavaScript runs in the browser and in the test suite.

## Power and energy

| Quantity | Definition |
| --- | --- |
| Available charging power | max(0, grid target − household demand) |
| EV input power | AC voltage × EV current |
| Battery input from grid | DC voltage × battery current ÷ 0.94 |
| Grid import | Household demand + EV input + battery input from grid |
| Energy stored per step in Wh | DC voltage × battery current × 0.90 × 10 ÷ 3600 |

Household demand excludes both chargers. Battery power in the graph and CSV is measured at the grid side of the converter. The usable capacity caps stored energy. A discrete final step may overshoot the requested percentage slightly. The deadline check uses the unrounded state of charge. The browser rounds the display.

## Dispatch

1. Reserve 6 A AC for an authorised EV when the budget allows. With an authorised EV and insufficient room for its minimum, both loads pause. Without EV authorisation, the home battery may use the budget.
2. In **Automatic**, divide the missing stored energy by remaining hours and storage efficiency. Round up to a whole 5 A DC step, subject to the DC limit and the budget. The car gets any remaining whole amperes. The controller recalculates at every step.
3. If demand rises above budget in automatic mode, first preserve as much of the existing EV current as fits and reduce battery current. On the following steps, recalculate the battery share.
4. **Car** fills the EV allocation first, then gives the battery any usable remainder. **Battery** requests the maximum battery share first after the EV minimum. Neither policy can force an infeasible target.
5. Apply reductions immediately. Increases require three stable intervals. A change in household demand restarts the stability check. Increase only one current at a time, by 1 A AC or 5 A DC. An EV starts at 6 A and after a pause needs at least 60 seconds off. The initial start has no prior pause.
6. Invalid readings suspend both loads. After reaching the battery target, including when starting above it, charging the home battery stops. For the next 60 seconds increases are blocked to model a pending reserve acknowledgement. This fixed delay is a simplified stand-in for a device response.

## Synthetic profiles

| Profile | Change relative to elapsed duration |
| --- | --- |
| Steady demand | Constant household demand |
| Demand spikes | Add 1,400 W from 18% to 28%, 3,200 W from 45% to 54%, and 1,800 W from 73% to 79% |
| Sensor outage | From 40% to 45% the simulated controller has no valid reading. The chart still shows the modelled house demand. |

Intervals include the start and exclude the end. In the default workload inspect samples at 11,330, 11,340, 11,350 and 11,390 seconds to see how current is redistributed.

## Reproduce the comparison

Run this from the source directory with Node.js. The first three fields are kWh at the EV charger, kWh stored in the home battery and final home battery percentage. The last field is peak import in kW.

```js
const {simulate} = require("./gridbalance.js");
for (const priority of ["auto", "ev", "battery"]) {
  const r = simulate({priority});
  console.log(priority, r.evKWh.toFixed(2), r.storedKWh.toFixed(2),
              r.finalPct.toFixed(1), (r.peakW / 1000).toFixed(2));
}
```

The default example uses 7 hours, 650 W base demand, a 6 kW import target, a 12 kWh home battery from 30% to 80%, 230 V AC, 52 V DC and current limits of 24 A AC and 50 A DC. These are illustrative inputs. They are not operating recommendations.

## CSV

Each row starts with the elapsed time in seconds. Power columns use watts, current columns use AC or DC amperes as labelled. The charge percentage is measured at the end of the interval. The validity and pending fields use 0 or 1. The final field explains a reduction, wait, pause, increase or steady allocation. No dates, device names, network details or raw household measurements are used.

## Applicability to Home Assistant

The public model separates household demand, EV input and home battery charging. If considering a future adapter, define the grid meter sign convention and whether a load sensor already includes the EV. Double-counting charging loads changes the available budget. A real device also needs explicit authorisation, acknowledgement, stale-data handling, reconnection tests and independent protection.

The simulator does not implement device protocols, firmware, contactor feedback, backup protections, inverter schedules, phase limits, solar forecasts, tariffs or vehicle-side limits. It does not replay a real installation. Grid targets are modelling inputs, not guarantees of instantaneous power limits.
