# GridBalance HA

**Monitor EV charging, home storage and the grid in Home Assistant, or try the separate offline simulator.**

v0.5.1 · Read-only card and Night proposal engine · English and Português · MIT · [Guia em português](docs/pt-PT.md)

## The oven turns on. Which battery waits?

[**Try GridBalance Night in your browser**](https://dajpereira.github.io/gridbalance-ha/night/#en) · [**Experimentar em português**](https://dajpereira.github.io/gridbalance-ha/night/#pt) · [Download v0.5.1](https://github.com/dajpereira/gridbalance-ha/releases/tag/v0.5.1)

Try **Fill demo** to map 41 fictional entities and export a Home Assistant simulation package. No account or hardware needed to explore the picker. To test the 11 automations, use an isolated HA instance with mock entities. The browser builds the YAML locally. The package emits proposals without sending device commands.

**Desafio de 1 kW** · No [simulador de potência](https://dajpereira.github.io/gridbalance-ha/), aumenta o consumo da casa e compara as prioridades. No configurador, escolhe **Preencher exemplo** para explorar as entidades. Testa o YAML apenas num HA isolado com entidades fictícias.

[Setup guide · Guia de teste](https://github.com/dajpereira/gridbalance-ha/blob/v0.5.1/docs/night-package.md) · [Missing a field? · Falta uma entidade?](https://github.com/dajpereira/gridbalance-ha/issues/new?template=night-beta.md)

**Upgrading from 0.5.0-beta.1?** Regenerate the YAML for your isolated test instance. The card update cannot replace previously exported packages. Never connect proposals to actuators. Keep exports private.

**Regression case** · 20 A at 230 V, 6,000 W target and 1,065 W of estimated household load leave 3,535 W for both chargers. With battery priority, the reference test proposes 6 A AC and 40 A DC at 50 V, projecting 4,573 W total instead of 5,636 W. [Run the same HA Core tests](docs/night-package.md#regression).

## Dashboard card · read only

[Installation and example configuration in English](docs/card.md#english) · [Instalação em português](docs/card.md)

[![Open GridBalance HA in My Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=dajpereira&repository=gridbalance-ha&category=plugin)

On Home Assistant 2026.11 or later, use **Settings → Marketplace → Add from link** with `https://github.com/dajpereira/gridbalance-ha`. Choose Dashboard if prompted. Older HACS instructions and manual installation are in the guide.

## Night plan · v0.5.1

[How recommendations work](docs/night.md#english) · [Configurar o plano noturno](docs/night.md)

Enable local, read-only estimates for a single-phase EV and a 40–62 V home battery. See which load gets priority, how much time is left and whether the battery is on track. The feature is off by default. The separate simulator still uses synthetic inputs.

![Night plan with synthetic readings](docs/night.png)

![Visual entity selection using fictional sensors](docs/editor.png)

### How the battery and EV share power

The [decision algorithm](dist/gridbalance-ha.js#L53-L148) is open source under MIT. Try the [worked example](examples/night.cjs) with `node examples/night.cjs`. It runs the card’s own calculation locally without Home Assistant. The [tests](tests/night.test.cjs) cover missing readings, peak demand and midnight transitions.

At 04:05 the example has 4.44 kWh left to store by 06:55. An active car needs a minimum share of 6 A. Automatic mode reserves the battery power needed to keep pace, in 5 A DC steps, then gives the remaining whole AC amps to the EV.

| Priority | EV (A AC) | Battery (A DC) | Projected grid (W) | Target at risk |
| --- | ---: | ---: | ---: | --- |
| Automatic | 10 | 35 | 4987 | No |
| EV | 16 | 5 | 4771 | Yes |
| Battery | 6 | 50 | 4865 | No |

These are calculated scenarios for one synthetic installation. The recommendation engine does not start sessions or change limits.

## Offline simulator

An EV is charging overnight. The home battery needs to reach a target before morning. A household appliance starts drawing another 3.2 kW. Which charger should give up power first? What happens when that load disappears?

GridBalance HA lets you explore those decisions in your browser. The project grew out of work on a Home Assistant setup with a Deye inverter and a wallbox. The simulator models selected decisions with invented inputs. It has no device drivers, Home Assistant service calls or live sensor access.

![GridBalance HA with the demand spikes scenario and automatic priority](docs/preview.png)

## Try it in a minute

1. Download and extract the source ZIP. Open **`index.html`** in a modern browser. Keep the two JavaScript files and the stylesheet next to it. If you have the single-file edition, simply open **`gridbalance-ha-v0.5.1.html`** instead.
2. Start with **Demand spikes**. The cursor starts 3 h 9 min into the simulation. The house load has just increased. Drag the cursor to inspect how the two chargers respond.
3. Switch between **Automatic**, **Car** and **Battery**. Watch the final battery percentage and EV energy change. **Reset** restores all model inputs.
4. Choose **Sensor outage** to see a pause and restart. Try a base demand above the grid target to see the case where stopping both chargers still leaves the house above target.
5. Use **Save CSV** to export the current synthetic run. Times are elapsed seconds. The browser does not upload data or save your settings between sessions.

There is no installation, server, account, API key or package manager involved. Both editions work offline. Use the sun and moon buttons to switch themes. The initial theme follows the browser. The language switch stays available in the header.

## What changes with priority?

These are reproducible model outputs for the default seven-hour **Demand spikes** example, starting at 30% with an 80% home battery target. The two energy columns describe different points in the system.

| Priority | EV energy at charger | Added to home battery | Final charge | Peak grid import |
| --- | ---: | ---: | ---: | ---: |
| Automatic | 24.91 kWh | 6.00 kWh | 80.0% | 5.96 kW |
| Car | 32.43 kWh | 0.00 kWh | 30.0% | 5.96 kW |
| Battery | 25.14 kWh | 6.00 kWh | 80.0% | 5.95 kW |

With car priority the EV can use nearly all the headroom. The remainder is too small for one battery charging step. Battery priority reaches the target earlier in this example. Discrete current steps and recovery delays can make the outcome change with the scenario. [Reproduce the results and inspect the assumptions](docs/model.md).

## Scope and limits

This is an independent planning experiment for a single-phase system. The model assumes ideal responses within a simulation step. It cannot predict switching transients, certify electrical limits or determine whether a particular vehicle will resume charging. The import target is a simulation input. The simulator does not control equipment. The separate dashboard card below uses read-only sensor data.

Only synthetic workloads ship with this version. We welcome feedback on missed cases, especially restarts, insufficient headroom and competing charge targets. Please follow the [contribution guide](CONTRIBUTING.md) to describe a case without sharing household data.

## Development

Use Node.js 22+ for tests and Python 3.11+ to build the ZIP and standalone HTML. Neither is required to use the simulator.

```sh
node --test tests/*.test.cjs
python3 night/configure.py
python3 tools/release.py
```

The simulator and Node tests use no third-party packages. Night tests require an isolated Home Assistant Core environment. Release artifacts and SHA-256 checksums go into `build/`. The builder packages an explicit set of source files. Review each file before publishing.

[Release notes](CHANGELOG.md) · [Privacy and security](SECURITY.md) · [MIT license](LICENSE)
