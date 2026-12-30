# GridBalance Night 0.5.1 · Ensaio local

O pacote YAML reúne as 11 automações num espaço de nomes próprio (`gb05_`). O cartão continua só de leitura. O pacote é independente da integração Python 0.4. Não uses ambos em simultâneo. Usa uma instância de ensaio sem ligação a equipamentos.

**Atualização da 0.5.0-beta.1** · Volta a gerar o YAML e substitui apenas a cópia anterior no HA de ensaio. Não carregues dois pacotes GB05 em paralelo. Uma atualização do cartão não altera o YAML. Mantém os eventos desligados de atuadores.

O limite total em W é o menor entre o objetivo e a tensão AC medida multiplicada pelo limite em A (perfil de 20 a 26 A, valores superiores limitados a 26 A). Subtrai-se depois a casa estimada. A tensão mínima de 210 V só se aplica à estimativa do consumo do carro. As leituras de potência do carro e bateria expiram aos 125 s, as tensões aos 900 s e o SOC aos 3600 s. O inversor tem de comunicar. Uma divergência acima de 100 W entre as leituras EV em W e kW invalida o plano. Confirma o atributo `plano` e os campos `valido`, `limite_w`, `casa`, `disponivel`, `a`, `dc` e `previsto`.

## Como experimentar

1. Abre o configurador autónomo `gridbalance-night.html` num navegador. Para o gerar a partir do código, executa `python night/configure.py` na raiz do projeto. Abre o ficheiro em `build/`.
2. Introduz a capacidade em Wh. Cola, se quiseres, uma lista de identificadores locais, um por linha. Cada campo sugere só entidades do domínio esperado. Também podes escrever os identificadores diretamente. O botão de exemplos preenche os campos vazios com nomes fictícios. Não cria sensores nem produz leituras.
3. Gera o YAML e guarda-o em privado. O configurador não contacta o HA. Não verifica unidades, polaridade, permissões nem a existência das entidades. A exportação contém os nomes que escolheste. Nunca a publiques.
4. Apenas no HA de ensaio, com as entidades fictícias preparadas, guarda o ficheiro como `packages/gb05_simulation.yaml`. Se já usas `packages: !include_dir_named packages`, basta esse ficheiro. Caso contrário, inclui o pacote na secção existente de `configuration.yaml` sem duplicar chaves.

```yaml
homeassistant:
  packages:
    gb05: !include packages/gb05_simulation.yaml
```

5. Valida a configuração e reinicia apenas o ambiente de testes. Verifica as 11 automações GB05, sem colisões de nomes. Define `input_datetime.gb05_fim` entre 00:01 e 07:00, o objetivo de importação, máximo EV, meta de carga e prioridade. Verifica `sensor.gb05_distribuicao` e o atributo `plano`.
6. No pacote de simulação, o modo **Simulação** calcula o plano. Para testar as transições com dispositivos fictícios, ouve o evento local `gb05_proposal`, liga a gestão conjunta, desliga a gestão solar concorrente, seleciona **Propostas** e usa o botão de autorização com o EV em espera. Neste ficheiro, mesmo em Propostas, os 13 pontos de comando externo apenas emitem propostas. Os auxiliares GB05 e as notificações locais continuam funcionais. Atualiza os simuladores para representar a resposta física. Sem essa confirmação o controlador pode bloquear a retoma.

## Contrato de entidades

- Rede monofásica em W, importação positiva, consumo com EV incluído, pinça CT com a mesma convenção, bateria em W com carga negativa, tensões em V, SOC em percentagem. A bateria é de baixa tensão (40–62 V).
- Wallbox com potência em W e kW, contador da sessão, corrente real, PWM anunciado, capacidade do cabo e limites em A. Estado 1 desligado, 2 em espera e 3 a carregar. Máscara EVSE 0 ou 1 conforme o contactor. Outros códigos bloqueiam a retoma. O comando de carga e a indicação de inibição são distintos.
- Inversor com limites DC em A, confirmação do limite, três permissões de carga da rede e dois alvos de SOC. Horários locais fixos 00–03 e 03–07. Registos de confirmação 300 e 700, flags 4 ou 5. A carga DC termina às 06:55. O script de atualização de horários é observado, não executado.
- Requer auxiliares externos de gestão conjunta, modo de inverno, gestão solar, corrente manual, potência manual, limite da rede e máximo de carga DC. Os identificadores são configuráveis. Para equipamentos com outras convenções são necessários adaptadores locais. Não substituas proteções por valores constantes.
- O perfil conserva os limites do algoritmo de referência, incluindo teto de 26 A, objetivo de 3000–6000 W, redução urgente aos 6500 W e corte aos 6800 W. Estes valores não são universais. Uma instalação com limites diferentes precisa de revisão própria.

## O que fazem as automações

| Função | Comportamento |
|---|---|
| Distribuição | Recalcula a cada 5 s, ajusta AC e DC e verifica a margem, a pinça CT e as confirmações. |
| Agendamento | Autoriza uma noite com o cabo ligado e a wallbox em espera. |
| Expiração | Cancela por prazo, comando, modo ou remoção do cabo. |
| Contador | Regista o valor inicial à meia-noite. |
| Reserva | Protege o SOC atingido no segundo horário e espera confirmação. |
| Fim | Encerra a sessão e desativa a carga da rede no fim da janela. |
| Comando manual | Desliga a gestão ao reconhecer uma alteração manual. |
| Limpeza de pausa | Remove a pausa após mudança de modo ou fim. |
| Cancelamento de retoma | Anula o pedido quando a sessão ou o comando muda. |
| Alerta | Avisa se a retoma continuar bloqueada. |
| Vigilância | Deteta falta de resposta e risco de falhar a meta. |

Ao reiniciar, o modo volta a Simulação e a autorização, a pausa, a reserva e o pedido de retoma são limpos. O pacote não garante a paragem física em caso de falha de comunicação ou de energia.

## English

Open the [bilingual picker](https://dajpereira.github.io/gridbalance-ha/night/) or download gridbalance-night.html and open it offline. Try **Fill demo** and export the simulation YAML. The sample names are fictional. They do not create entities. Only use an isolated test instance with matching mock entities. Never share generated YAML.

To test all 11 automations, include the YAML as a Home Assistant package as shown above. Check configuration and restart the test instance. Set the end time to 07:00 and inspect the plan on sensor.gb05_distribuicao. The default Simulação mode calculates a plan. Select Propostas to exercise the session logic with mock entities. Listen for gb05_proposal events. No device services are called. Local helpers and persistent notifications are updated. The package uses Portuguese labels.

The profile assumes single-phase AC, a 40–62 V battery, compatible EVSE codes and 00–03 and 03–07 time slots. Mapping names alone does not establish hardware compatibility. Run python tests/night_package.py with Home Assistant Core 2026.12.3 for isolated tests.

## Regression

Use a fresh Python 3.14 environment (3.14.2 or newer in that series). No live HA or hardware credentials are needed.

```sh
python -m pip install homeassistant==2026.12.3
python tests/night_package.py
```

The test creates disposable HA Core instances. It loads the original package, then exercises proposals at a fixed scheduling hour with fictional states. The 20 A, 230 V case uses a 6,000 W target, 2,380 W load including 1,380 W EV, zero initial battery power, 50 V DC, 3,000 W DC maximum and battery priority. The estimated home load includes a 65 W allowance. Expect 4,600 W total limit, 3,535 W available, 6 A AC, 40 A DC and 4,573 W projected. Raising total household load including EV to 5,100 W should propose stopping the wallbox and reducing DC to zero. Missing grid data should also inhibit charging. Hardware behaviour and actual electrical protection are outside these tests.

For feedback, reproduce with fictional readings and use [the Night issue form](https://github.com/dajpereira/gridbalance-ha/issues/new?template=night-beta.md). Keep your exports private.
