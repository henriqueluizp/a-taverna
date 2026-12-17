# Decisões Técnicas e Resolução de Regras Ambíguas — A Taverna

Este documento registra decisões arquiteturais e resoluções autônomas de regras ambíguas antes da implementação do motor (Fase 2).

## Decisões de Regras de Jogo

### D-01: Proteção ativa do Guardião (Thoran) vs. ataque da Assassina (Vesper)
- **Contexto**: Como ação principal, o Guardião recebe 1 moeda e protege outro jogador contra o próximo ataque da Assassina até o início do próximo turno do Guardião.
- **Resolução**:
  - A proteção é um estado público (`protectedFromAssassin: true` no alvo, associado ao `protectorId`).
  - Se a Assassina declarar ataque contra um jogador protegido, o ataque **pode** ser declarado (a Assassina ainda gasta as 3 moedas na declaração e pode ser desafiada normalmente); se a Assassina não for derrubada por desafio, a proteção ativa **consome-se automaticamente** na fase de bloqueio/resolução e **cancela o ataque sem necessidade de novo bloqueio nem desafio**, pois o Guardião já passou pela janela de desafio quando concedeu a proteção.
  - A proteção expira automaticamente no início do próximo turno do Guardião que a concedeu, caso ainda não tenha sido consumida, ou se esse Guardião for eliminado antes.
  - Um Guardião não pode proteger a si mesmo como ação principal (o texto da regra diz "protege outro jogador"); contra ataques a si mesmo, o Guardião usa seu bloqueio reativo normal.

### D-02: Ordem de desempate e simultaneidade em janelas de reação
- **Resolução**:
  - Na janela de desafio (`action_challenge_window` e `block_challenge_window`), **o primeiro desafio válido recebido pelo servidor** vence imediatamente e fecha a janela.
  - Na janela de bloqueio (`block_window`), para ações direcionadas (`habilidade_ladina`, `habilidade_assassina`) apenas o alvo é elegível. Para `explorar`, qualquer adversário ativo é elegível e o primeiro bloqueio válido recebido vence e abre `block_challenge_window`.
  - Se todos os jogadores elegíveis passarem (ou o temporizador expirar), a janela encerra antecipadamente.

### D-03: Custos reservados e ações canceladas
- **Resolução**:
  - Custos de `contratar_mercenario` (7), `comprar_informacao` (3), `habilidade_assassina` (3, ou 2 com Caçadores de Recompensa) e `habilidade_barbaro` (2) são descontados no momento da declaração.
  - Se a ação for bloqueada ou cancelada por blefe descoberto, o custo **não é reembolsado** (conforme seção 9 da especificação).

### D-04: Eliminação durante a resolução de desafio
- **Resolução**:
  - Se o alvo de uma ação (ex.: Assassina) desafiar a Assassina e perder o desafio:
    1. O alvo perde 1 influência pelo desafio perdido.
    2. Se o alvo ainda tiver influência ativa, a ação da Assassina continua normalmente (abrindo janela de bloqueio para o alvo).
    3. Se o alvo já foi eliminado pelo desafio perdido, a ação da Assassina encerra sem efeito adicional (alvo não está mais ativo).
  - Se o declarante da ação perder a última influência em um blefe descoberto, ele é eliminado imediatamente e a ação é cancelada.

### D-05: Habilidades com baralho ou alvo em casos de borda
- **Alquimista (Eldric)**: compra até 2 cartas disponíveis no baralho (`min(2, deck.length)`), junta às suas cartas ativas e escolhe exatamente a mesma quantidade comprada para devolver ao baralho, que é reembaralhado. Nunca altera a quantidade de influências ativas.
- **Oráculo (Morrigan)**: visualiza até `min(2, activeCardsOfTarget)` cartas ativas aleatórias do alvo, sem repetição.
- **Ilusionista (Silas)**: escolhe 1 de suas cartas ativas e a troca por 1 carta ativa aleatória do alvo (ambos precisam ter ao menos 1 carta ativa). Apenas o Ilusionista e o alvo sabem suas próprias novas cartas; demais jogadores apenas veem que houve troca secreta (bots invalidam confiança anterior sobre ambos).
- **Ladina (Nyra) e Bárbaro (Brakk)**: podem escolher qualquer adversário ativo, mesmo que possua menos moedas do que o máximo roubável/destrutível (rouba/destrói `min(valor, target.coins)`). Se o alvo tiver 0 moedas, a ação ainda é permitida (pode ser usada para forçar blefe/desafio), resultando em 0 moedas transferidas/destruídas.
- **Ação padrão por timeout de turno**: se o jogador tiver `>= 10` moedas, executa `contratar_mercenario` contra um adversário ativo aleatório; caso contrário, executa `trabalhar`.

### D-06: Empate por limite de tempo da partida
- **Resolução**:
  - Caso o limite máximo de duração (`maxDurationMinutes`) seja atingido, a partida encerra ao final do turno atual.
  - Critérios de desempate para vencedor: (1) maior número de influências ativas; (2) maior quantidade de moedas; (3) menor suspeita; (4) sorteio determinístico via PRNG do motor.

### D-07: Escolhas pendentes com única opção (`lose_influence` e `illusionist_swap`)
- **Resolução**:
  - Adicionado `kind: 'illusionist_swap'` em `PrivateGameState.pendingChoice` (`@taverna/shared` e `@taverna/protocol`) para que o Ilusionista (Silas) escolha qual carta ativa sua trocar quando possuir 2 ou mais cartas ativas.
  - Quando um jogador possui apenas 1 carta ativa e precisa perder influência (`lose_influence`) ou trocar com o Ilusionista (`illusionist_swap`), a única carta ativa é resolvida automaticamente sem abrir fase ociosa de `choose_card`, mantendo fluidez e evitando cliques desnecessários (inclusive garantindo eliminação imediata em edge cases de desafio).
  - Durante `alchemist_return`, `getPrivateState(actor).hand` inclui temporariamente as cartas compradas do baralho para que o jogador/bot visualize todas as opções antes de devolver a mesma quantidade ao baralho; `getPublicState()` mantém `influence` inalterado.

## Decisões Técnicas

### T-01: Bundling de `@taverna/server` com `tsup`
- Os pacotes internos `@taverna/*` expõem `src/index.ts` diretamente para máxima agilidade em dev/testes/typecheck. No build de produção do servidor (`pnpm build`), `tsup` empacota os pacotes internos em `apps/server/dist/index.js` mantendo dependências nativas (`better-sqlite3`, `fastify`, `socket.io`) externas.

### T-02: Zod v3 (`^3.24.2`) no protocolo
- Escolhida a série estável 3.24.x para garantir compatibilidade plena entre `@taverna/protocol`, `@taverna/server` e `@taverna/web` com TypeScript 5.9 em strict mode.
