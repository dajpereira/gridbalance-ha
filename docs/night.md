# Plano noturno · Night plan

[English](#english) · [Instalar o cartão](card.md)

A partir da 0.3, o cartão pode estimar como repartir a potência durante a noite. A opção vem desligada. O cálculo só corre no navegador enquanto o cartão está aberto. Não há chamadas de serviço, gestão em segundo plano ou comandos aos equipamentos. O simulador offline continua separado.

![Exemplo com dados fictícios](night.png)

## Experimentar o algoritmo

O [cálculo de repartição](../dist/gridbalance-ha.js#L53-L148) é o mesmo que o cartão usa. Com Node.js, executa `node examples/night.cjs` na raiz do projeto. Podes alterar as leituras fictícias no [exemplo](../examples/night.cjs) e comparar as três prioridades. No cenário inicial, a prioridade ao carro deixa a meta da bateria em risco. A distribuição automática prevê 10 A AC para o carro e 35 A DC para a bateria.

## Configuração

1. No editor, escolhe a potência líquida da rede, a potência DC da bateria, a potência AC da wallbox, o consumo da casa e a percentagem da bateria. Confirma os sinais. A convenção interna é positiva ao importar e ao carregar. Usa W ou kW para potência e % para carga.
2. Em **Plano noturno · monofásico**, ativa a opção e indica se o consumo da casa já inclui o carro. Este consumo deve excluir a carga da bateria. Usa apenas instalações monofásicas com bateria entre 40 e 62 V e um mínimo do carro de 6 A.
3. Indica capacidade útil, máximo do carro já limitado pelo cabo, potência DC máxima e limite total de importação em amperes. Indica objetivo de rede, meta de carga e tensões, ou associa entidades. Os valores fixos são entradas do modelo. Não alteram os limites dos equipamentos.
4. Escolhe início, fim e prioridade. Por omissão, a janela vai das 00:00 às 07:00 no fuso do HA. A bateria termina cinco minutos antes. As entidades associadas a objetivo, meta, tensões, prioridade ou fim prevalecem sobre valores fixos. Usa uma hora sem data. Os limites AC/DC apresentados na lista de leituras são informativos.
5. Se o estado de carregamento não estiver associado, o cartão assume uma sessão a partir de 150 W. A permissão opcional da bateria em off exclui a carga pela rede. Uma reserva pendente em on suspende o cálculo. Sem estas duas entidades o modelo assume carga permitida e nenhuma confirmação pendente.

Exemplo fictício para o editor YAML

```yaml
type: custom:gridbalance-ha-card
night: true
grid: sensor.example_grid
load: sensor.example_load
car: sensor.example_ev
battery: sensor.example_battery
soc: sensor.example_soc
invert_battery: true
load_basis: included
night_start: "00:00:00"
night_end: "07:00:00"
night_priority: auto
capacity_kwh: 12
max_ev_a: 16
max_dc_w: 2500
line_a: 25
grid_w: 5000
target_pct: 85
grid_v: 230
battery_v: 50
```

## Como interpretar

O cartão estima a base da casa pelo maior de zero, consumo sem carro mais 65 W e importação sem os carregadores corrigida pela descarga. Assume conversão de 94% e armazenamento de 90%. Não soma produção solar à margem. O menor entre o objetivo e a potência equivalente ao limite de corrente restringe a importação total.

A sessão do carro reserva 6 A quando há margem. Sem esse mínimo, a simulação pausa ambas as cargas se o carro estiver ativo. A opção automática calcula a energia em falta dividida pelo tempo útil e rendimento, arredonda para cima em passos de 5 A DC e distribui os amperes AC inteiros restantes. O cálculo usa pelo menos 210 V para estimar a procura do carro. A prioridade Carro usa primeiro a margem para o veículo. Bateria dá preferência à bateria após os 6 A. Sem sessão, a bateria pode aproveitar toda a margem. A meta em risco significa que o ritmo calculado seria insuficiente se as condições se mantivessem.

Acima do objetivo, o modo automático tenta preservar a corrente estimada do carro e reduzir primeiro a bateria. A mais de 200 W de excesso limita aumentos, aos 500 W restringe o carro a 6 A e retira a parcela da bateria, e aos 800 W suspende a estimativa. Uma descarga superior a 250 W também suspende o cálculo. Para considerar aumentos pede 30 s de margem acima de 260 W e descarga inferior a 150 W. O cartão mostra o cenário calculado mesmo durante a espera. Estes parâmetros experimentais não são proteções elétricas.

Potências expiram após 125 s, tensões medidas após 15 min e carga percentual após 60 min, com aviso aos 15 min. As idades máximas de potência e carga são configuráveis. O cartão usa last_reported ou last_updated. Alguns sensores só atualizam quando mudam de valor. Se o plano ficar oculto, verifica a atualização, a unidade e a disponibilidade das entidades. O prazo das potências aplica-se também às opções dinâmicas de sessão, permissão, reserva, limite, meta, horário e prioridade fornecidas por sensor, sensor binário ou interruptor. Os auxiliares de configuração persistentes podem manter o mesmo valor. Não supõe que um sensor em falta vale zero.

Não reproduz a confirmação do contactor, PWM, erros do carregador, leituras redundantes, períodos do inversor ou a retoma física. Não avalia o estado elétrico do equipamento. As correntes são estimativas de repartição e não instruções de operação.

## English

Enable **Night plan** in the card editor. Select grid, household load, EV power, battery DC power and battery level. Import and charging are positive after sign correction. Set load_basis to included or excluded for EV demand. Load must exclude battery charging. Set your usable capacity, EV and cable maximum, DC charging power cap, total grid current limit, target import, battery target and AC/DC voltages. The YAML example uses fictional values. Bound target, limit, voltage, battery_voltage, priority and end entities override fixed values. Set night_priority to auto, ev or battery.

Single phase only, with a 40–62 V battery. The schedule uses Home Assistant local time and supports crossing midnight. The battery cutoff defaults to five minutes before the end. An existing EV session reserves 6 A where possible. Auto estimates the DC power needed to meet the deadline, allocates 5 A steps and assigns remaining whole AC amps to the EV. The estimate uses 94% conversion and 90% storage efficiency. The lower of grid watts and the current-based limit caps total import.

Without active, EV power of at least 150 W implies an active session. Optional allowed and pending entities use on/off. A pending reserve, invalid or stale data, discharge above 250 W or import at least 800 W over target suppress advice. Current power readings expire after 125 seconds by default, measured voltages after 15 minutes and SOC after 60 minutes. Live sensor, binary_sensor and switch overrides also expire at the power freshness limit. Persistent settings can remain unchanged. A stable margin is observed for 30 seconds before suggesting increases. The split remains a projection throughout. This browser-only display never controls equipment, verifies hardware interlocks or runs when closed.
