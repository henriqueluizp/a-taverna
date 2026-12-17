# Arquitetura — A Taverna

## Visão Geral

Monorepo TypeScript gerenciado por **pnpm Workspaces**, com arquitetura cliente-servidor autoritativa para execução em rede local (LAN) e pronta para futura hospedagem pública.

```text
a-taverna/
├── apps/
│   ├── web/            # Frontend React + Vite + Tailwind + PixiJS + Zustand + Howler
│   └── server/         # Backend Fastify + Socket.IO + Drizzle ORM + SQLite + Pino
├── packages/
│   ├── shared/         # Tipos de domínio, erros tipados e interfaces comuns
│   ├── config/         # Constantes centralizadas de balanceamento, timers e paleta
│   ├── game-content/   # Personagens, eventos, bots, frases, conquistas e rótulos PT-BR
│   ├── protocol/       # Schemas Zod Client->Server e Server->Client + Ack + versões
│   ├── game-engine/    # Motor de regras puro, determinístico e desacoplado
│   └── bot-engine/     # IA clássica dos bots (Utility AI, memória, Monte Carlo)
├── tests/              # Testes de integração, multiplayer, simulação e E2E
├── docs/               # Documentação viva do projeto
└── scripts/            # Scripts auxiliares de inicialização e automação
```

## Princípios Arquiteturais

1. **Servidor Autoritativo**: toda validação de regra, aleatoriedade, temporizador e projeção de estado acontece no servidor. Clientes enviam intenções e recebem projeções validadas.
2. **Motor de Jogo Puro (`@taverna/game-engine`)**: zero dependência de HTTP, WebSocket, SQLite ou DOM. Pode rodar partidas inteiras via CLI/Vitest com PRNG determinístico.
3. **Isolamento de Informação Privada**: o servidor projeta `PublicGameState` (broadcast para a sala) e `PrivateGameState` (envio unicast por jogador). Bots consomem exclusivamente `BotObservation` (mesmas informações que um humano teria).
4. **Contratos Compartilhados (`@taverna/protocol`)**: validação em tempo de execução com Zod, `actionId` para idempotência e `stateVersion` para ordenação estrita.
5. **Origem Única em Produção**: em `pnpm build && pnpm start`, o Fastify serve os arquivos estáticos compilados de `apps/web/dist` e o endpoint Socket.IO na mesma porta (`0.0.0.0:3000`).

## Fluxo de Dados em Tempo Real

```mermaid
sequenceDiagram
    participant C as Cliente (Web/Celular)
    participant S as Servidor (Fastify + Socket.IO)
    participant E as GameEngine
    participant B as BotEngine

    C->>S: game:action { actionId, stateVersion, type, target }
    S->>S: Valida sessão, rate limit, schema Zod, idempotência
    S->>E: declareAction(intent)
    E-->>S: Novo estado + eventos de domínio
    S-->>C: Ack { ok: true, stateVersion }
    S-->>C: game:public-state (broadcast) + game:private-state (unicast)
    S->>B: BotObservation (para bots elegíveis)
    B-->>S: Intenção de reação (com delay natural)
```
