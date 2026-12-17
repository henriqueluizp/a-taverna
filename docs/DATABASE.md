# Banco de Dados — A Taverna

## Stack de Persistência

- **Engine**: SQLite local (arquivo configurável via `DATABASE_PATH`, padrão `./data/taverna.db`; suporta `:memory:` em testes).
- **Driver**: `better-sqlite3` com `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL` e `PRAGMA busy_timeout = 5000`.
- **ORM e Migrações**: Drizzle ORM (`apps/server/src/database/schema.ts`) + migrações SQL versionadas (`apps/server/src/database/migrations/0001_initial.sql` e `runMigrations()` em `apps/server/src/database/migrations.ts`), aplicadas automaticamente na inicialização do servidor com controle na tabela `schema_migrations`.

## Modelo de Tabelas (Seção 18)

| Tabela | Responsabilidade |
|---|---|
| `players` | Identidade persistente por dispositivo (`id`, `device_token_hash`, `nickname`, `avatar`, `created_at`, `updated_at`). |
| `sessions` | Sessões persistentes para reconexão (`id`, `player_id`, `token_hash`, `room_code`, `last_seen`, `expires_at`, `created_at`). Tokens **nunca** são armazenados em texto puro. |
| `matches` | Metadados das partidas finalizadas (`id`, `room_code`, `mode`, `is_competitive`, `started_at`, `finished_at`, `duration_seconds`, `winner_player_id`, `winner_nickname`, `winner_is_bot`, `total_rounds`, `player_count`, `human_count`). |
| `match_players` | Participação e métricas por jogador em cada partida (`match_id`, `player_id`, `nickname`, `avatar`, `is_bot`, `bot_difficulty`, `bot_personality`, `placement`, `won`, `bluffs`, `bluffs_succeeded`, `challenges_correct`, `challenges_wrong`, `gold_earned`, `eliminations`, `final_influence`). |
| `match_events` | Log público estruturado de eventos da partida (`match_id`, `seq`, `kind`, `state_version`, `payload_json`, `created_at`) — estritamente sanitizado, sem cartas ocultas. |
| `player_statistics` | Agregados por jogador, segregados em `category = 'competitive'` (2+ humanos) e `category = 'bots'` (1 humano + bots): `matches_played`, `wins`, `bluffs`, `bluffs_succeeded`, `challenges_correct`, `challenges_wrong`, `current_streak`, `best_streak`, `gold_earned`, `eliminations`, `updated_at`. |
| `achievements` | Conquistas desbloqueadas por jogador (`player_id`, `achievement_id`, `match_id`, `unlocked_at`), com índice único em `(player_id, achievement_id)`. |

## Separação de Estatísticas

- **Competitivo (`competitive`)**: partidas com **2 ou mais jogadores humanos** (`is_competitive = 1`). Alimentam o **Ranking Geral** e o **Ranking Semanal** (últimos 7 dias).
- **Contra Bots (`bots`)**: partidas com **1 jogador humano contra bots** (`is_competitive = 0`). Alimentam exclusivamente o **Ranking vs. Bots** e o painel de treino do jogador.

## Conquistas Avaliadas Automaticamente

| ID | Nome | Critério |
|---|---|---|
| `mestre_do_blefe` | Mestre do Blefe | Vencer uma partida com 3 ou mais blefes bem-sucedidos |
| `rei_da_taverna` | Rei da Taverna | Alcançar 10 vitórias acumuladas |
| `detetive` | Detetive | Acertar 5 desafios em uma única partida |
| `ultimo_sobrevivente` | Último Sobrevivente | Vencer uma partida com apenas 1 influência restante |
| `maos_de_ouro` | Mãos de Ouro | Acumular 15 moedas em uma partida |
| `vitoria_improvavel` | Vitória Improvável | Vencer após ficar com 0 moedas e 1 influência durante a partida |

## Endpoints REST de Persistência

- `GET /api/ranking?scope=global|weekly|bots&limit=50` — Ranking geral competitivo, semanal (7 dias) ou contra bots.
- `GET /api/matches?limit=30` — Histórico recente de partidas finalizadas com participantes e colocações.
- `GET /api/players/me` (header `x-device-token`) — Perfil do jogador local com estatísticas competitivas, estatísticas vs. bots, conquistas desbloqueadas e partidas recentes.

## Regras de Segurança e Integridade

- Tokens de dispositivo e sessão são armazenados exclusivamente como hash **HMAC-SHA256** (`SESSION_SECRET`). Quando `SESSION_SECRET` não é definido no ambiente, o servidor gera e persiste um segredo local com permissão `0600` ao lado do banco (`data/.session-secret`) para preservar a identidade dos jogadores entre reinicializações.
- `sanitizePublicEngineEvent()` filtra explicitamente os campos gravados em `match_events`, garantindo que nenhuma carta oculta ou mão privada chegue ao banco.
- `data/` e todos os arquivos `*.db*` permanecem fora do controle de versão (`.gitignore`).
