# GridBalance HA · Simulação de carga noturna

[English](../README.md) · Versão 0.5.1

[Instalar o cartão de leitura no Home Assistant](card.md) · O simulador abaixo funciona em separado.

O que acontece se um eletrodoméstico começar a consumir mais energia enquanto o carro e a bateria de casa estão a carregar? Podes comparar três estratégias, observar as reduções de corrente e perceber se a bateria chega à meta a tempo.

A ideia nasceu de uma instalação com Home Assistant, um inversor Deye e uma wallbox. O simulador usa apenas exemplos fictícios e funciona sem qualquer ligação aos equipamentos.

[Plano noturno com dados reais](night.md)

[Pacote Night e validação no HA de ensaio](night-package.md) · Se usaste a beta, gera novamente o YAML. A atualização do cartão não altera pacotes exportados nem automações particulares.

## Abrir e experimentar

1. Extrai o ZIP e abre **index.html** num navegador recente. Mantém os ficheiros JavaScript e CSS junto ao HTML. Em alternativa, abre diretamente o ficheiro único **gridbalance-ha-v0.5.1.html**.
2. Se a interface surgir em inglês, seleciona **PT** no topo. O sol e a lua alternam entre fundo claro e escuro. Ao abrir, a página segue a preferência do navegador. Para voltar aos parâmetros iniciais, escolhe **Repor**.
3. No cenário **Picos de consumo**, o cursor começa nas 3 h 09 min de simulação. Nesse instante o consumo da casa sobe de 650 W para 3 850 W. O simulador pede 0 A à bateria e reduz o carro para 9 A. Avança dez segundos e observa a nova repartição.
4. Experimenta as três prioridades. **Automática** estima quanto reservar para atingir a meta no tempo restante. **Carro** dá ao veículo a primeira escolha da potência disponível. **Bateria** dá preferência à bateria doméstica depois de garantir o mínimo do carro quando há margem e autorização.
5. Seleciona **Falha de leitura** para observar uma paragem e a retoma gradual. Desativa **Carro autorizado** para estudar apenas a bateria de casa.
6. Em **Mais parâmetros**, ajusta a capacidade útil, os limites de corrente e as tensões. **Guardar CSV** cria um ficheiro local com uma linha por intervalo de dez segundos.

## Ler os resultados

A linha tracejada é o objetivo de importação. As áreas empilhadas representam a casa, a energia da rede usada para carregar a bateria e o carro. A altura total dá a potência instantânea simulada. Arrasta o cursor ou usa as setas do teclado para explorar cada intervalo.

O simulador mede a energia do carro à entrada da wallbox. A corrente da bateria é apresentada em amperes DC e a do carro em amperes AC. A conversão para watts permite compará-las. A carga final refere-se à bateria doméstica. A percentagem mostrada para cada intervalo corresponde ao fim desses dez segundos.

Com os parâmetros iniciais e picos de consumo, o modo Automático estima **24,91 kWh** na wallbox e **80,0%** na bateria doméstica. Com prioridade ao carro, a estimativa sobe para **32,43 kWh** e a bateria fica em **30,0%**. São resultados de simulação. Não representam medições de uma casa.

## Limites e privacidade

- O programa assume uma instalação monofásica, tensão constante e respostas ideais. A carga mínima de 6 A e os passos de 5 A DC são regras deste modelo.
- Ao atingir a meta, a bateria deixa de carregar e o modelo bloqueia aumentos de corrente durante um minuto para representar a confirmação da reserva.
- Se o consumo da casa ultrapassar o objetivo por si só, o gráfico mostra o excesso mesmo com os carregamentos parados.
- O simulador não controla equipamentos, não se instala no HACS e não valida a segurança de uma instalação elétrica.
- Os parâmetros ficam apenas na memória da página. O CSV inclui os valores simulados. Se introduzires parâmetros parecidos com os da tua casa, revê o ficheiro antes de o partilhar.

Para sugerir uma melhoria, usa valores inventados e indica o cenário, a prioridade e o resultado que esperavas. Não envies registos reais, credenciais, configurações, capturas de ecrã da instalação ou cópias de segurança.

[Modelo e exemplos reproduzíveis em inglês](model.md) · [Licença MIT](../LICENSE)
