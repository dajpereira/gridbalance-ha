# GridBalance HA · Cartão do Home Assistant

[English](#english) · [Simulador offline](pt-PT.md)

O cartão mostra leituras atuais no teu painel. O simulador é uma página independente. O cartão não envia comandos, não cria entidades e não reproduz as automações da instalação original.

## Instalar

1. Quando a versão 0.2 estiver publicada, abre o HACS, menu ⋮, **Repositórios personalizados**. Adiciona `https://github.com/dajpereira/gridbalance-ha` na categoria **Dashboard** (Painel). [Guia HACS](https://hacs.xyz/docs/faq/custom_repositories/).
2. Procura **GridBalance HA**, descarrega a versão 0.2 ou superior e atualiza o navegador. A v0.1 contém apenas o simulador. Se o recurso não aparecer automaticamente, confirma em Definições → Painéis → ⋮ → Recursos, em modo avançado. Adiciona apenas uma vez como módulo JavaScript, com o caminho `/hacsfiles/gridbalance-ha/gridbalance-ha.js`.
3. Em alternativa, para experimentar antes da publicação, copia apenas [gridbalance-ha.js](../dist/gridbalance-ha.js) para `/config/www/gridbalance-ha.js` numa instalação de teste. Usa o recurso `/local/gridbalance-ha.js` como módulo JavaScript. Não combines os dois métodos.
4. Num painel de teste, escolhe **Editar painel → Adicionar cartão → GridBalance HA**. Seleciona uma entidade para começar. Confirma a pré-visualização e guarda. Volta a abrir o painel para confirmar as escolhas.

![Editor com entidades fictícias](editor.png)

## Escolher sensores

Todos os campos são opcionais. Não alteres nomes na tua instalação. Confirma a unidade na entidade. Potência instantânea aceita W ou kW. Energia acumulada em kWh não serve. Usa importação líquida na rede e potência bidirecional da bateria. Por omissão, valores positivos significam importação e carregamento. Se o sensor for negativo nesses casos, ativa a inversão correspondente. Confirma com uma leitura conhecida. Dois sensores unidirecionais exigem um sensor líquido criado à parte.

O cartão também aceita potência da wallbox, produção solar, consumo total e carga da bateria (%). Em **Mais leituras e limites** podes associar tensão (V), corrente (A), estado do carregamento, plano, gestão, prioridade, meta (%), objetivo de potência (W/kW), hora de fim e limites AC/DC (A). Usa entidades já disponíveis. Se uma estiver em falta, indisponível ou com unidade incompatível, a leitura fica assinalada. Um zero medido continua a ser zero.

Exemplo opcional no editor YAML com identificadores inventados

```yaml
type: custom:gridbalance-ha-card
grid: sensor.example_grid_power
battery: sensor.example_battery_power
invert_battery: true
car: sensor.example_charger_power
soc: sensor.example_battery_level
sun: sensor.example_solar_power
```

Não precisas de tokens. Quem tiver acesso ao painel pode ver as leituras e, conforme as permissões, os identificadores. Não publiques a configuração real. Para remover, elimina o cartão do painel de teste e depois o recurso pela via usada para instalar. Deixa os sensores, os outros cartões e as automações intactos.

## English

The read-only dashboard card displays current states. It runs separately from the simulator. No device commands, automatic charging, tariffs, history or new entities are included.

1. Once version 0.2 is available, add `https://github.com/dajpereira/gridbalance-ha` in HACS → ⋮ → Custom repositories → Dashboard. Download GridBalance HA 0.2 or newer and refresh. Check for the JavaScript module `/hacsfiles/gridbalance-ha/gridbalance-ha.js` under Settings → Dashboards → ⋮ → Resources (advanced mode) if needed. Avoid duplicates.
2. Alternatively, copy the JS file from dist to `/config/www/gridbalance-ha.js` on a test instance and register `/local/gridbalance-ha.js` as a JavaScript module. Use only one method.
3. Edit a test dashboard, add GridBalance HA, select at least one entity, save and reopen. All fields are optional. The YAML example above uses invented IDs.
4. Use signed net power in W or kW, never cumulative kWh. Positive grid means import and positive battery means charging. Reverse each sign separately if needed. Verify against a known reading. Separate import/export or charge/discharge sensors require a net sensor. Use % for battery levels, A for currents and V for voltage. Only map optional settings that already exist. Missing or incompatible readings are flagged.
5. Share only synthetic examples. Dashboard viewers may see readings and configuration. Remove the card and its dedicated resource to uninstall. Leave existing entities untouched.

## Release checks

The 0.2 card was loaded as a local JavaScript module in a separate Home Assistant Core 2026.12.3 dashboard with synthetic sensors. To repeat the checks on a test instance, use an empty dashboard and the example above with your own test IDs.

| Check | Expected result |
| --- | --- |
| Select 2.41 kW grid power | 2,410 W import in English |
| Invert the grid direction, save and reload | 2,410 W export, selection retained |
| Read −850 W battery power with battery inversion enabled | 850 W charging |
| Assign a percentage sensor to grid or a missing ID to the EV | Unit warning or missing entity, no invented zero |
| Add one more sensor with the visual picker | Only selected rows appear |
| Switch between Portuguese and English and view on a narrow phone | Translated labels, no horizontal overflow |

The distribution check covers file layout and discovery. An end-to-end HACS download needs a published version. No physical inverter or EV was operated in these checks.
