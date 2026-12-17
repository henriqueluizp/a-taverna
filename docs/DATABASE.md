# Banco de Dados — A Taverna

## Stack de Persistência

- **Engine**: SQLite local (arquivo configurável via `DATABASE_PATH`, padrão `./data/taverna.db`).
- **Driver**: `better-sqlite3` (síncrono, alta performance, zero serviço externo).
- **ORM e Migrações**: Drizzle ORM + `drizzle-kit` com migrações SQL versionadas em `apps/server/src/database/migrations/`.

## Modelo de Tabelas (Seção 18)

| Tabela | Responsabilidade |
|---|---|
| `players` | Identidade persistente por dispositivo (`id`, `device_token_hash`, `nickname`, `avatar`, `created_at`, `updated_at`). |
| `sessions` | Sessões ativas/recentes para reconexão (`id`, `player_id`, `token_hash`, `room_code`, `expires_at`, `created_at`). Tokens **nunca** são armazenados em texto puro. |
| `matches` | Metadados das partidas finalizadas (`id`, `room_code`, `mode`, `is_competitive`, `started_at`, `finished_at`, `duration_seconds`, `winner_player_id`, `total_rounds`). |
| `match_players` | Participação e métricas por jogador em cada partida (`match_id`, `player_id`, `is_bot`, `bot_difficulty`, `bot_personality`, `placement`, `bluffs`, `bluffs_succeeded`, `challenges_correct`, `challenges_wrong`, `gold_earned`, `eliminations`). |
| `match_events` | Log público estruturado de eventos da partida (sem cartas ocultas) para auditoria e histórico. |
| `player_statistics` | Agregados por jogador, separados entre **competitivo (humanos)** e **contra bots** (`player_id`, `category`, `matches_played`, `wins`, `bluffs`, `bluffs_succeeded`, `challenges_correct`, `challenges_wrong`, `current_streak`, `best_streak`, `updated_at`). |
| `achievements` | Conquistas desbloqueadas por jogador (`player_id`, `achievement_id`, `unlocked_at`, `match_id`). |

## Regras de Segurança e Integridade

- Tokens de dispositivo e sessão são armazenados exclusivamente como hash SHA-256 com segredo/salt (`SESSION_SECRET`).
- Nenhuma carta oculta é persistida em `match_events`.
- Estatísticas competitivas (partidas apenas entre humanos ou com maioria humana, conforme regra definida) ficam segregadas das partidas solo/contra bots.
- O banco permanece persistente entre reinicializações do servidor e fora do controle de versão (`.gitignore`).
