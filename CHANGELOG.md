# GridBalance HA releases

## v0.5.1 · Total import limit and Night proposals

- Count household load against both the AC current ceiling and grid target. Use measured voltage for the import ceiling and conservative voltage for demand.
- Apply the effective limit to increases, restart and margin checks. Pause both shares when an authorised EV lacks its minimum.
- Reject stale live overrides in the card, missing inverter communication and stale or inconsistent power inputs in Night. Check the actual allocated DC share for target risk.
- Include Night source, HA Core tests, synthetic scenarios and offline picker. Regenerate previously exported YAML in an isolated test system.
- The dashboard remains read-only. Night only emits proposals for devices. This release adds no hardware control.

## v0.5.0-beta.1 · Simulation only

- Build an offline package with a bilingual picker and 41 entity roles.
- Exercise 11 overnight automations using local proposals and mock states. No device controls are included.
- This beta leaves the stable card unchanged.

## v0.3.0 · Night plan

- Opt-in read-only recommendations, including time remaining, power allocation, reasoning and data quality checks.
- Support Home Assistant local time, midnight crossings and configurable charge targets.
- Marketplace link and setup instructions for Home Assistant 2026.11+.

## v0.2.0 · Experimental dashboard card

- Choose any subset of 17 existing entities with a visual editor in English or Portuguese.
- Read current values with W/kW conversion and independent grid and battery sign settings.
- Install one JavaScript module via a custom HACS repository or manually. The offline simulator stays independent.
- Release artifacts now go in build/. Only the card belongs in dist/.

## v0.1.0 · Offline charging simulator

First experimental release for exploring the effect of household demand on overnight EV and battery charging.

- Compare three allocation priorities and three synthetic household scenarios.
- Inspect power, AC and DC current, charge level and the reason for each decision.
- Explore a missed battery target, a sensor outage and a reserve acknowledgement delay.
- Switch between English and Portuguese, choose a light or dark theme and export a local CSV.
- Run the same allocation model in the browser and in automated tests.

Open the standalone HTML or extract the source archive and open `index.html`. This version has no Home Assistant installation step and sends no equipment commands. The examples demonstrate model behaviour only.

Feedback is welcome on reproducible cases where the priorities behave unexpectedly. Please use invented values and omit device identifiers.
