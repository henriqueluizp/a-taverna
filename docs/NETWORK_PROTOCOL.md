# Protocolo de Comunicação — A Taverna

Todos os contratos são definidos e validados via **Zod** em `packages/protocol/src/index.ts` (`PROTOCOL_VERSION = 1`).

## Garantias de Transporte

1. **Validação estrita**: todo payload recebido do cliente passa por `parseClientEvent(name, payload)`. Payloads inválidos retornam `Ack` negativo (`INVALID_PAYLOAD`).
2. **Idempotência**: comandos de jogo (`game:action`, `game:challenge`, `game:block`, `game:pass`, `game:choose-card`) exigem `actionId` único (8–64 chars). Reenvios do mesmo `actionId` retornam `{ ok: true, duplicate: true }` sem reexecutar a ação.
3. **Ordenação e Versionamento**: cada transição do motor incrementa `stateVersion`. Comandos com `stateVersion` obsoleto são rejeitados com `STALE_STATE` e o cliente recebe ressincronização.
4. **Segregação de Privacidade**: o servidor nunca transmite cartas secretas em eventos broadcast. Cada cliente recebe `game:public-state` + seu próprio `game:private-state`.

## Eventos Client → Server

| Evento | Payload Principal | Descrição |
|---|---|---|
| `room:create` | `nickname, avatar, settings?, deviceToken?` | Cria uma nova sala e define o solicitante como anfitrião. |
| `room:join` | `code, nickname, avatar, password?, deviceToken?` | Entra em uma sala existente pelo código de 6 caracteres. |
| `room:leave` | `{}` | Sai da sala atual. |
| `room:ready` | `ready` | Marca/desmarca estado de pronto no lobby. |
| `room:update-settings` | `settings` | Atualiza configurações da sala (apenas anfitrião). |
| `room:kick` | `playerId` | Expulsa um participante (apenas anfitrião). |
| `room:transfer-host` | `playerId` | Transfere a administração da sala. |
| `room:list` | `{}` | Solicita listagem de salas públicas. |
| `bot:add` | `difficulty?, personality?` | Adiciona um bot à sala. |
| `bot:remove` | `botId` | Remove um bot da sala. |
| `bot:update` | `botId, difficulty?, personality?` | Altera dificuldade/personalidade de um bot. |
| `game:start` | `{}` | Inicia a partida (apenas anfitrião). |
| `game:action` | `actionId, stateVersion, type, target?` | Declara ação principal do turno. |
| `game:challenge` | `actionId, stateVersion` | Desafia a declaração ou bloqueio atual. |
| `game:block` | `actionId, stateVersion, type, claimedCharacter` | Declara bloqueio na janela de bloqueio. |
| `game:pass` | `actionId, stateVersion` | Passa na janela de reação atual. |
| `game:choose-card` | `actionId, stateVersion, cardIds` | Escolhe carta(s) para perda de influência ou Alquimista. |
| `game:rematch` | `{}` | Solicita revanche ao fim da partida. |
| `chat:send` | `text` | Envia mensagem sanitizada no chat da sala. |
| `session:resume` | `token` | Retoma sessão após desconexão e ressincroniza estado. |

## Eventos Server → Client

- `room:state`, `room:list`, `room:error`
- `game:public-state`, `game:private-state`
- `game:turn-started`, `game:action-declared`, `game:reaction-window`
- `game:challenge-result`, `game:block-result`
- `game:card-revealed`, `game:player-eliminated`, `game:event-triggered`, `game:finished`
- `session:restored`, `chat:message`
