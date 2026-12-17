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
- [x] **Fase 4 — Multiplayer** *(concluída)*
  - Servidor autoritativo Fastify + Socket.IO implementado em `apps/server/src/` (`infrastructure/logger.ts`, `infrastructure/network.ts`, `infrastructure/qrcode.ts`, `infrastructure/http.ts`, `security/crypto.ts`, `security/rateLimiter.ts`, `security/sanitize.ts`, `sessions/sessionManager.ts`, `rooms/roomManager.ts`, `matches/types.ts`, `matches/matchController.ts`, `sockets/gateway.ts`, `server.ts`, `index.ts`).
  - Rede local LAN: escuta em `0.0.0.0:PORT` (padrão `3000`), detecção automática de interfaces IPv4 (`os.networkInterfaces()`), suporte a `HOST_IP`, banner de inicialização no terminal, QR Code local via pacote `qrcode` (`/api/qrcode` em SVG/DataURL), endpoints `/api/health`, `/api/network`, `/api/rooms` e suporte a servir `apps/web/dist` na mesma origem via `@fastify/static` com fallback SPA.
  - Segurança e sessões: logs estruturados Pino com redaction de cartas ocultas/tokens/senhas, tokens criptográficos armazenados apenas como hash HMAC-SHA256 (`SessionRepository` pronto para plugar SQLite na Fase 7), rate limiting por socket/IP, sanitização de chat contra XSS, CORS configurável (`CORS_ORIGIN`/`ALLOWED_ORIGINS`), bloqueio de dupla conexão simultânea e reconexão completa via `session:resume` → `session:restored`.
  - Salas e orquestração de partidas: códigos únicos de 6 caracteres, salas públicas/privadas com senha opcional (hash), gestão de bots (adicionar/remover/editar), expulsão, transferência manual e automática de host, limpeza de salas abandonadas, validação Zod de todos os eventos com ack/idempotência/`stateVersion`, projeções estritas (`game:public-state` vs `game:private-state` individual), temporizadores no servidor, bot takeover após 20s de desconexão (devolvendo controle em ponto seguro ao reconectar), execução de bots em tempo real + chat contextual e revanche (`game:rematch`), além de hooks `MatchPersistenceHooks` prontos para a Fase 7.
  - 10 novos testes de integração multiplayer em `tests/integration/` (`http-and-rooms.test.ts` e `multiplayer-match.test.ts`) cobrindo REST, salas, permissões, partidas completas, privacidade estrita, isolamento entre salas, idempotência, concorrência de desafios, timeouts e reconexão + takeover de bot.
  - Validação limpa de `pnpm test` (54/54), `pnpm typecheck`, `pnpm lint` e `pnpm build`.
- [x] **Fase 5 — Interface** *(concluída)*
  - Identidade visual medieval de taverna em `apps/web/src/styles/index.css` e `components/` com a paleta oficial (`#17110F`, `#38251B`, `#805031`, `#E8B85C`, `#EAD7AD`, `#873C42`, `#526A49`, `#517BA3`), ícones SVG próprios, botões táteis, modais acessíveis e suporte a `reducedMotion`.
  - Camada de rede e estado em `services/` (`storage.ts`, `api.ts`, `socket.ts` usando `window.location.origin`), stores Zustand (`useSettingsStore`, `useSessionStore`, `useRoomStore`, `useGameStore`, `useChatStore`, `useToastStore`) e hooks (`useSocketSync` com reconexão automática `session:resume`, `useCountdown` sincronizado com o servidor).
  - Mesa principal em **PixiJS 8** (`rendering/TavernTableCanvas.tsx`) com registro extensível de texturas (`rendering/textureRegistry.ts`) pronto para plugar sprites 16-bit na Fase 6, tábuas de madeira, velas/brasas animadas, baralho central, pilha de moedas e assentos interativos dos adversários (avatares, moedas, influências, cartas reveladas, suspeita 0–100, turno, bot e seleção direta de alvo).
  - Todas as telas implementadas em português brasileiro sem botões mortos: Menu Principal (`features/home/HomePage.tsx` com *Jogar contra bots*, *Criar sala*, *Entrar em sala*, *Encontrar salas* via `/api/rooms` e link direto `/entrar/:code`), Lobby (`features/lobby/LobbyPage.tsx` com QR Code LAN via `/api/qrcode` + seletor `/api/network`, gestão de bots, expulsão/transferência de host, chat e configurações), Partida (`features/game/` com barra de ações básicas/habilidades, reação Desafiar/Bloquear/Passar, modais de escolha obrigatória, segredos privados de Oráculo/Comprar informação, banner de Eventos da Taverna, histórico/chat recolhível e tela de encerramento com pódio, estatísticas reais, Revanche e Retornar ao lobby), Como jogar (`features/tutorial/`), Ranking (`features/ranking/` conectado a `/api/ranking` com fallback limpo para a Fase 7) e Configurações (`features/settings/`).
- [ ] **Fase 6 — Polimento**
- [ ] **Fase 7 — Persistência**
- [ ] **Fase 8 — Validação final**
