# GridBalance Night · 0.4.0-beta.1 experimental

## Português

Protótipo para uma instalação de ensaio isolada. O cartão do Marketplace continua apenas a ler dados. O controlo é uma integração Python separada. Requer uma fase, bateria de 40–62 V e limites em amperes com confirmação independente. Ainda não foi validado em equipamento real.

1. Num HA de testes com entidades fictícias, copia a pasta `automation/custom_components/gridbalance_night` para `config/custom_components/gridbalance_night`, reinicia esse HA e adiciona **GridBalance Night** em **Definições → Dispositivos e serviços → Adicionar integração**.
2. Escolhe entidades distintas no formulário. Mantém **Simulação sem comandos** marcada. Define os limites da instalação, capacidade em Wh, objetivo de carga, prioridade e horas locais inteiras (1–12 horas, admite passagem da meia-noite).
3. Simula uma sessão já iniciada com todas as confirmações ativas. Liga o interruptor GridBalance Night dentro da janela. Observa os atributos `status`, `next_ac_a` e `next_dc_a`. A simulação calcula o próximo passo a partir das leituras, sem simular a resposta do equipamento.
4. Para mudar de modo, desliga, remove a entrada e adiciona-a de novo. Desmarcar a simulação permite comandos reais após ligar o interruptor. Ensaiar apenas com atuadores fictícios. Nunca usar em paralelo com outra automação de potência.

| Entidades | Contrato |
|---|---|
| Rede, consumo, EV, bateria | W ou kW. Importação positiva. Indica se o consumo inclui o EV e se a carga da bateria é negativa. |
| Tensões, SOC, PWM, corrente EV, confirmação DC | V, %, A. PWM em amperes anunciados. Confirmação DC é o limite lido no inversor, não a corrente instantânea. |
| Dois números graváveis | AC a partir de 6 A, passos de 1 A. DC desde 0 A, passos de 5 A. Zero tem de suspender a carga DC. |
| Quatro sensores binários | Reserva horária confirmada, EVSE saudável, contactor fechado e autorização externa da sessão. Todos ligados. A autorização deve expirar e respeitar o comando manual. |
| Interruptor da wallbox | Desligar tem de interromper a carga. O controlador nunca liga a wallbox. |

Não substituas confirmações por constantes. Os sensores têm de reportar em menos de 125 s, incluindo os números e as confirmações técnicas. A autorização e o interruptor são verificados pelo estado. Não há alternativa por pinça CT nesta versão. O controlador não programa a reserva, não interpreta códigos proprietários e não retoma sessões. É preciso fornecer estes sinais localmente.

A cada 5 s estima o consumo da casa e usa o menor valor entre o objetivo e o limite AC convertido em watts. Em automático distribui a energia em falta até cinco minutos antes do fim. A bateria tem prioridade em `battery` e o carro em `car`. Só aumenta um limite após 30 s de margem. Acima do objetivo em mais de 200 W ou a partir de 6500 W reduz para 6 A e 0 A se houver margem para o mínimo. A partir de 6800 W, ou sem margem, interrompe a sessão. Estes tetos internos nunca substituem os limites locais.

Ao desligar o controlo ativo, perder uma confirmação, detetar uma alteração externa, atingir o fim ou falhar a leitura, pede a paragem da wallbox e 0 A DC. Não repõe limites anteriores. Antes de armar, uma recusa não altera nada. No arranque fica desligado. A paragem não é garantida nem confirmada fisicamente. Uma falha do HA ou da rede pode deixar o último comando ativo. Exige proteções independentes e paragem local por perda de comunicação.

## English

Isolated test systems only. Copy `automation/custom_components/gridbalance_night` under the test HA configuration's `custom_components`, restart and add GridBalance Night. Keep simulation checked. Map distinct synthetic entities using the English form. Use positive grid import, W or kW, V, SOC in percent and A. PWM means advertised amps. DC feedback must independently confirm the requested limit. The charger switch must stop charging when off and DC zero must inhibit charging. Supply genuine reserve, EVSE health, contactor and session permission signals. Numeric readings and the first three interlocks must report within 125 seconds.

Arm the switch for an already active single-phase session inside the local window. Inspect the next AC/DC limits in its attributes. Remove and add the entry again to change mode. Clearing simulation allows writes when armed. Test with mock actuators only. Never run competing controllers. The controller does not start or resume charging, program reserve schedules or decode vendor faults. A stop, timeout, external setpoint change, lost feedback or session end requests charger off and DC zero. Previous limits are not restored. Commands may fail or persist across outages. Independent hardware protection and local communication-loss shutdown are essential.

Run from the repository root with Home Assistant Core 2026.12.3 installed in an isolated Python environment.

```sh
python tests/controller.py
python tests/ha_setup.py
```
