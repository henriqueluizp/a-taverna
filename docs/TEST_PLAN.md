# Plano de Testes — A Taverna

## Pirâmide de Qualidade

1. **Testes Unitários (Vitest — Fase 2 e Fase 3)**
   - Motor de regras (`packages/game-engine`): distribuição, conservação de cartas, saldo não negativo, todas as 8 habilidades, ações básicas, obrigatoriedade de Mercenário com 10+ moedas, máquina de estados completa, blefes, desafios, bloqueios, concorrência de desafios, eliminação durante resolução, eventos aleatórios, suspeita e vitória.
   - IA dos bots (`packages/bot-engine`): testes de privacidade (verificação de que bots só acessam `BotObservation`), memória e decaimento, validade 100% das ações geradas, respeito ao orçamento de CPU.
   - Protocolo (`packages/protocol`): validação de schemas Zod, rejeição de payloads inválidos, `actionId` e `stateVersion`.

2. **Testes de Integração e Multiplayer (Vitest + Socket.IO Client — Fase 4 e Fase 7)**
   - Criação/entrada/saída de salas, senhas, expulsão e transferência automática de anfitrião.
   - Isolamento entre salas simultâneas.
   - Segregação de estado privado (espectadores e adversários nunca recebem cartas ocultas).
   - Idempotência (`actionId` duplicado) e rejeição de `stateVersion` obsoleto.
   - Temporizadores controlados pelo servidor, reconexão por token e takeover temporário de bot após 20s.
   - Persistência SQLite, migrações, ranking geral/semanal e conquistas.

3. **Simulação Headless de Balanceamento (Fase 3 e Fase 8)**
   - Script `pnpm simulate` executando **≥ 10.000 partidas** entre bots (2 a 10 participantes, todas as personalidades e dificuldades) com sementes registradas.
   - Geração de `docs/BALANCE_REPORT.md` com métricas reais (duração em turnos, taxa de vitória por personalidade/dificuldade, uso de habilidades, blefes, desafios, vantagem do primeiro jogador e zero estados inválidos).

4. **Testes E2E Multiplayer (Playwright — Fase 8)**
   - Múltiplos contextos de navegador simulando jogadores simultâneos em desktop e viewport mobile.
   - Revisão visual com screenshots das telas principais (Menu, Lobby, Mesa, Encerramento).
   - Validação de rede LAN entre dispositivos físicos (registrada explicitamente se pendente por ausência de segundo dispositivo).
