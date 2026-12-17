# Plano e Resultados de Testes — A Taverna

## Pirâmide de Qualidade e Evidências Reais

### 1. Testes Unitários (Vitest)
- **Motor de Regras (`packages/game-engine/src/__tests__/`)** — **31/31 passando**:
  - `deck-and-setup.test.ts` (5): distribuição inicial, baralho dinâmico, conservação de cartas (`assertInvariants`), determinismo com seed.
  - `basic-actions.test.ts` (6): Trabalhar, Explorar, Contratar Mercenário (incluindo obrigatoriedade com 10+ moedas), Comprar Informação, Apostar a Sorte e saldo não negativo.
  - `character-abilities.test.ts` (8): todas as 8 habilidades (Aldren, Nyra, Thoran, Vesper, Eldric, Morrigan, Brakk, Silas).
  - `bluff-challenge-block.test.ts` (6): máquina de estados, blefes, desafios, bloqueios, desafio de bloqueio, concorrência de desafios, proteção do Guardião e custos não reembolsáveis.
  - `suspicion-events-privacy-fullmatch.test.ts` (6): suspeita 0–100, os 7 eventos aleatórios, privacidade das projeções e partidas completas determinísticas.
- **Inteligência Artificial dos Bots (`packages/bot-engine/src/__tests__/`)** — **13/13 passando**:
  - `privacy-and-validity.test.ts` (5): isolamento estrito via `BotObservation`, validade 100% nas 24 combinações de personalidade × dificuldade.
  - `memory-and-inference.test.ts` (3): memória episódica, contagem de cartas, decaimento/invalidação após trocas.
  - `montecarlo-chat-fullmatch.test.ts` (5): Monte Carlo dentro do orçamento de CPU, chat local anti-spam e partidas completas 100% bots.

### 2. Testes de Integração e Carga Multiplayer (Vitest + Socket.IO Real)
- **Integração (`tests/integration/`)** — **13/13 passando**:
  - `http-and-rooms.test.ts` (4): `/api/health`, `/api/network`, `/api/qrcode`, `/api/rooms`, salas públicas/privadas com senha, expulsão, transferência de host e limpeza.
  - `multiplayer-match.test.ts` (6): partidas completas via WebSocket, privacidade estrita, isolamento entre salas, idempotência (`actionId`), concorrência de desafios, timeouts e reconexão + takeover de bot após 20s.
  - `persistence-and-ranking.test.ts` (3): migrações SQLite, persistência entre reinicializações, hash HMAC-SHA256 de tokens, ausência de cartas ocultas no banco, separação humano vs. bots, ranking semanal, 6 conquistas e endpoints `/api/ranking`, `/api/matches`, `/api/players/me`.
- **Carga Concorrente (`tests/multiplayer/load.test.ts`)** — **1/1 passando (~632ms)**:
  - 8 salas simultâneas em paralelo (8 clientes Socket.IO reais + 24 bots = 32 participantes concorrentes) concluindo partidas completas com isolamento total e zero erros.

**Total Vitest (`pnpm test`)**: **12 arquivos, 58/58 testes passando** (~2.0s).

### 3. Simulação Headless de Balanceamento (`pnpm simulate`)
- **10.000 partidas automatizadas** entre bots (2 a 10 participantes, todas as personalidades e dificuldades, seed `42`).
- **0 estados inválidos** registrados; relatório completo em [`docs/BALANCE_REPORT.md`](./BALANCE_REPORT.md).

### 4. Testes E2E Multiplayer com Playwright (`pnpm test:e2e`)
Executados sobre o build real de produção (`apps/server/dist/index.js` servindo `apps/web/dist` na mesma origem, SQLite temporário) — **3/3 suítes passando**:
1. **`tests/e2e/multiplayer-and-mobile.spec.ts` (Multiplayer 2 contextos isolados)**: Alice cria sala e abre QR Code LAN; Bruno entra pelo código em outro `BrowserContext`; trocam chat; jogam partida completa com bloqueio + desafio + escolha de influência + eventos; validam privacidade estrita (3 cartas na mão local, sem vazamento no DOM/`localStorage`) e confirmam persistência competitiva em `/ranking`.
2. **`tests/e2e/multiplayer-and-mobile.spec.ts` (Responsividade Mobile `390x844`)**: valida Menu, Lobby e Mesa de Partida em viewport de celular com `scrollWidth <= innerWidth + 2` (sem overflow horizontal) e zero erros de console.
3. **`tests/e2e/solo-and-navigation.spec.ts` (Navegação + Solo contra Bots)**: valida Menu, Como jogar, Configurações (volume, mudo, movimento reduzido), Ranking e partida solo contra 3 bots executando turnos reais sem `console.error` nem `pageerror`.

### 5. Revisão Visual com Screenshots Reais (`docs/screenshots/`)
- `01-home-desktop.png`, `02-lobby-qrcode.png`, `03-game-desktop.png`, `04-game-mobile.png`, `05-ranking.png`, `06-tutorial.png`.
- Inspecionados visualmente; ajustes aplicados em `apps/web/index.html` (favicon), `apps/web/src/features/game/GamePage.tsx` (scroll vertical no mobile) e `apps/web/src/rendering/TavernTableCanvas.tsx` (escala de assentos e posicionamento de "Rodada" em telas estreitas `< 480px`).

### 6. Validação Física em LAN (Pendente)
- O servidor escutando em `0.0.0.0`, detecção de IPv4 local, QR Code (`/api/qrcode`) e sessões simultâneas em contextos isolados foram validados automaticamente.
- A validação física conectando um **segundo dispositivo real (ex.: celular ou outro computador)** na mesma rede Wi-Fi permanece explicitamente registrada como **pendente**, pois a validação foi conduzida em máquina única.
