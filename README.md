# A Taverna

**A Taverna** é um jogo multiplayer local (LAN) original de cartas, blefe e dedução social em pixel art 16-bit, jogável diretamente no navegador no computador ou celular, com suporte a partidas entre humanos, solo contra bots ou híbridas (de 2 a 10 participantes).

## Destaques

- **100% local e sem custo de nuvem**: basta iniciar o servidor em um computador da rede local e compartilhar o link IPv4 ou o QR Code do lobby.
- **8 personagens originais**: Mercador, Ladina, Guardião, Assassina, Alquimista, Oráculo, Bárbaro e Ilusionista — com blefes, desafios, bloqueios, Sistema de Suspeita e 7 Eventos da Taverna.
- **Bots com IA clássica (zero LLM / zero API externa)**: 6 personalidades independentes e 4 dificuldades (até Monte Carlo no nível Mestre), respeitando estritamente as mesmas regras e privacidade dos jogadores humanos.
- **Mesa interativa em pixel art 16-bit e áudio local**: ilustrações originais, animações sincronizadas ao servidor e trilha/efeitos sonoros em Howler.js com suporte a movimento reduzido e acessibilidade.
- **Persistência SQLite, Ranking e Conquistas**: banco SQLite local com migrações versionadas, ranking geral (humanos), semanal e vs. bots, histórico de partidas, perfil por dispositivo e 6 conquistas desbloqueáveis.

## Início Rápido

### Linux / macOS

```bash
./iniciar.sh
```

### Windows

Clique duas vezes em `iniciar.bat` ou execute no terminal:

```bat
iniciar.bat
```

### Docker Compose

```bash
docker compose up -d --build
```

O banco SQLite permanece salvo no volume persistente `taverna_data` (`/app/data/taverna.db`).

### Via pnpm (desenvolvimento ou produção)

```bash
pnpm install
pnpm dev              # desenvolvimento (servidor + Vite com hot reload)
pnpm build            # compila web e servidor
pnpm start            # inicia servidor de produção em 0.0.0.0:3000
```

Após iniciar, o terminal exibirá os endereços de acesso local (`http://localhost:3000`) e da rede local (ex.: `http://192.168.0.105:3000`). Depois de instalado, o jogo funciona totalmente **sem internet**.

## Comandos do Monorepo

| Comando | Finalidade |
|---|---|
| `pnpm install` | Instala todas as dependências do monorepo |
| `pnpm dev` | Executa backend e frontend em modo de desenvolvimento |
| `pnpm build` | Compila frontend (`apps/web/dist`) e servidor (`apps/server/dist`) |
| `pnpm start` | Inicia o servidor de produção servindo interface + Socket.IO + REST |
| `pnpm test` | Executa toda a suíte de testes automatizados (Vitest) |
| `pnpm test:e2e` | Executa testes E2E multiplayer (Playwright) |
| `pnpm simulate` | Executa o simulador headless de balanceamento de bots |
| `pnpm lint` | Analisa o código com ESLint |
| `pnpm typecheck` | Verifica tipos TypeScript em todos os pacotes |

## Documentação

- [Guia de Instalação, LAN e Firewall](docs/INSTALLATION.md)
- [Regras do Jogo](docs/GAME_RULES.md)
- [Design do Jogo](docs/GAME_DESIGN.md)
- [Arquitetura do Sistema](docs/ARCHITECTURE.md)
- [Banco de Dados, Ranking e Conquistas](docs/DATABASE.md)
- [Protocolo de Rede](docs/NETWORK_PROTOCOL.md)
- [Inteligência Artificial dos Bots](docs/BOT_INTELLIGENCE.md)
- [Segurança](docs/SECURITY.md)
- [Relatório de Balanceamento](docs/BALANCE_REPORT.md)
- [Progresso do Projeto](docs/PROGRESS.md)
