# Progresso do Projeto — A Taverna

## Resumo das Fases

- [x] **Fase 1 — Fundação** *(concluída)*
  - Inspeção do ambiente (macOS arm64, Node v26.11.1, pnpm 9.15.9, Git 2.54.0).
  - Criação do monorepo TypeScript (`pnpm-workspace.yaml`, `tsconfig.base.json` strict, ESLint, Prettier, Vitest, `.env.example`, `.gitignore`).
  - Implementação completa de `@taverna/shared`, `@taverna/config`, `@taverna/game-content` e `@taverna/protocol`.
  - Criação dos esqueletos compiláveis de `@taverna/game-engine`, `@taverna/bot-engine`, `@taverna/server` e `@taverna/web`.
  - Documentação inicial completa em `docs/` incluindo `DECISIONS.md`.
  - Validação limpa de `pnpm install`, `pnpm typecheck`, `pnpm lint` e `pnpm build`.
- [x] **Fase 2 — Motor de jogo** *(concluída)*
  - Implementação completa e independente de UI/rede/DB em `@taverna/game-engine` (`rng.ts`, `deck.ts`, `rules.ts`, `events.ts`, `types.ts`, `engine.ts`, `index.ts`).
  - Baralho dinâmico com conservação verificável (`assertInvariants()`), RNG criptográfico (`node:crypto`) e PRNG determinístico (`createSeededRng`).
  - Todas as 5 ações básicas, 8 habilidades originais, máquina de estados explícita (blefes, desafios, bloqueios, desafio de bloqueio, proteção do Guardião, escolhas pendentes, idempotência por `actionId`, `stateVersion` e `handleTimeout`).
  - Sistema de Suspeita (0–100), os 7 eventos aleatórios da taverna (a cada 3 rodadas completas), projeções estritas (`getPublicState`, `getPrivateState`, `getBotObservation`) e estatísticas de partida.
  - 31 testes unitários em Vitest cobrindo todas as mecânicas, edge cases e partidas completas determinísticas.
- [x] **Fase 3 — Bots** *(concluída)*
  - Implementação completa da IA clássica em `@taverna/bot-engine` (`types.ts`, `memory.ts`, `inference.ts`, `utility.ts`, `montecarlo.ts`, `chat.ts`, `worker.ts`, `bot.ts`, `index.ts`) sem LLMs, sem GPU e sem APIs externas.
  - Privacidade estrita garantida por `BotObservation` + `sanitizeObservation`, memória episódica por bot (`BotMemory`) com limite por dificuldade e decaimento/invalidação de confiança em trocas (Alquimista/Ilusionista/substituição de desafio).
  - Contagem de cartas + probabilidade hipergeométrica + atualização Bayesiana para declarações ativas + Utility AI com 6 personalidades independentes (`agressivo`, `medroso`, `mentiroso`, `detetive`, `estrategista`, `caotico`) e 4 dificuldades (`facil`, `normal`, `dificil`, `mestre`).
  - Nível Mestre com simulação Monte Carlo limitada por orçamento de CPU (`cpuBudgetMs`) com fallback garantido e wrapper de Worker Thread (`worker.ts`), além de chat contextual local com anti-spam/anti-repetição (`maybeSpeak`) e delay artificial configurável (`computeReactionDelayMs`).
  - Simulador headless em `tests/simulation/run-simulation.ts` (`pnpm simulate`), executado com **10.000 partidas reais** (2–10 jogadores, seed `42`, **0 estados inválidos**), gerando `docs/BALANCE_REPORT.md` com progressão monotônica de dificuldade (`facil < normal < dificil < mestre`).
  - 13 novos testes automatizados em Vitest (`packages/bot-engine/src/__tests__/`) cobrindo privacidade, validade nas 24 combinações, memória/invalidação, orçamento de CPU, chat anti-spam e partidas completas 100% bots.
- [ ] **Fase 4 — Multiplayer**
- [ ] **Fase 5 — Interface**
- [ ] **Fase 6 — Polimento**
- [ ] **Fase 7 — Persistência**
- [ ] **Fase 8 — Validação final**
