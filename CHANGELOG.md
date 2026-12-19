# GridBalance HA releases

## v0.1.0 · Offline charging simulator

First experimental release for exploring the effect of household demand on overnight EV and battery charging.

- Compare three allocation priorities and three synthetic household scenarios.
- Inspect power, AC and DC current, charge level and the reason for each decision.
- Explore a missed battery target, a sensor outage and a reserve acknowledgement delay.
- Switch between English and Portuguese, choose a light or dark theme and export a local CSV.
- Run the same allocation model in the browser and in automated tests.

Open the standalone HTML or extract the source archive and open `index.html`. This version has no Home Assistant installation step and sends no equipment commands. The examples demonstrate model behaviour only.

Feedback is welcome on reproducible cases where the priorities behave unexpectedly. Please use invented values and omit device identifiers.
