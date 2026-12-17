# Guia de Instalação e Execução — A Taverna

## Requisitos do Ambiente (Apenas na Máquina Anfitriã)

- **Node.js** 20+ LTS (recomendado 22 LTS).
- **pnpm** 9+ (ou `corepack enable`).
- Alternativamente, **Docker** + **Docker Compose** (dispensa instalação local de Node/pnpm).
- Os demais jogadores na rede local **não precisam instalar nada** — basta um navegador moderno no computador ou celular.

## Início Rápido (Recomendado)

### Linux e macOS

```bash
./iniciar.sh
```

O script verifica Node.js/pnpm, cria `.env` a partir de `.env.example` se necessário, instala dependências, compila a aplicação, aplica as migrações SQLite automaticamente e exibe os endereços locais no terminal. Para forçar recompilação, execute `./iniciar.sh --rebuild`.

### Windows

Execute `iniciar.bat` com duplo clique ou pelo Prompt de Comando / PowerShell:

```bat
iniciar.bat
```

Para forçar recompilação: `iniciar.bat --rebuild`.

### Docker Compose

```bash
docker compose up -d --build
```

- A aplicação fica disponível em `http://localhost:3000` e no IP LAN da máquina anfitriã.
- O banco SQLite fica persistido no volume Docker `taverna_data` (`/app/data/taverna.db`), preservando ranking, histórico e conquistas entre reinicializações e rebuilds.
- Para definir um IP específico no banner/QR Code: `HOST_IP=192.168.0.105 docker compose up -d`.

## Instalação Manual via pnpm

```bash
git clone <repositorio> a-taverna
cd a-taverna
cp .env.example .env
pnpm install
pnpm build
pnpm start
```

### Variáveis de Ambiente (`.env`)

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `3000` | Porta TCP do servidor HTTP + Socket.IO |
| `HOST` | `0.0.0.0` | Interface de escuta (todas as interfaces LAN) |
| `HOST_IP` | *(auto)* | IP LAN preferencial exibido no banner e QR Code |
| `DATABASE_PATH` | `./data/taverna.db` | Caminho do arquivo SQLite local |
| `ALLOWED_ORIGINS` | *(vazio)* | Lista separada por vírgula de origens CORS permitidas |
| `SESSION_SECRET` | *(auto)* | Segredo HMAC-SHA256 para hash de tokens de sessão |
| `LOG_LEVEL` | `info` | Nível de log Pino (`debug`, `info`, `warn`, `error`, `silent`) |

## Comandos Disponíveis

| Comando | Descrição |
|---|---|
| `pnpm install` | Instala dependências do monorepo |
| `pnpm dev` | Inicia servidor backend e frontend Vite em modo de desenvolvimento |
| `pnpm build` | Compila frontend (`apps/web/dist`) e backend (`apps/server/dist`) |
| `pnpm start` | Inicia o servidor de produção servindo Web + REST + Socket.IO na mesma porta |
| `pnpm test` | Executa a suíte de testes unitários e de integração (Vitest) |
| `pnpm test:e2e` | Executa testes E2E multiplayer (Playwright — Fase 8) |
| `pnpm simulate` | Executa o simulador headless de balanceamento de bots |
| `pnpm lint` | Verifica estilo e regras estáticas com ESLint |
| `pnpm typecheck` | Executa verificação de tipos TypeScript em todos os pacotes |

## Execução Sem Internet

Após concluir `pnpm install` e `pnpm build` (ou o build da imagem Docker), todos os assets, fontes, sons, regras, bots e banco SQLite são 100% locais — nenhuma conexão com a internet é necessária para jogar.

## Acesso pela Rede Local (LAN)

1. Inicie o servidor com `./iniciar.sh`, `iniciar.bat`, `pnpm start` ou `docker compose up -d`.
2. O terminal exibirá o endereço local (`http://localhost:3000`) e o endereço IPv4 da rede (ex.: `http://192.168.0.105:3000`).
3. Compartilhe o endereço IPv4 ou o **QR Code** exibido dentro do lobby para que celulares e outros computadores entrem na mesma sala.

## Solução de Problemas em LAN

### 1. Firewall do Sistema Operacional

Permita conexões de entrada TCP na porta `3000` (ou a porta configurada em `PORT`):

- **macOS**: *Ajustes do Sistema → Rede → Firewall → Opções* → permita conexões de entrada para `node`.
- **Windows**: ao iniciar pela primeira vez, aceite o alerta do **Windows Defender Firewall** para *Redes Privadas*. Caso tenha recusado, libere via PowerShell (Administrador):
  ```powershell
  New-NetFirewallRule -DisplayName "A Taverna (LAN)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
  ```
- **Linux (UFW)**:
  ```bash
  sudo ufw allow 3000/tcp
  ```

### 2. Isolamento de Wi-Fi (AP Isolation / Client Isolation)

Redes Wi-Fi corporativas, de hotéis ou redes de convidados frequentemente ativam **AP Isolation**, impedindo que dispositivos no mesmo Wi-Fi conversem entre si.

- **Sintoma**: o jogo abre no computador anfitrião (`localhost:3000`), mas o celular exibe *tempo esgotado* ao acessar `http://<IP>:3000`.
- **Solução**: conecte os dispositivos a uma rede privada/roteador sem isolamento de clientes ou use um ponto de acesso (hotspot) local compartilhado.

### 3. Múltiplas Interfaces de Rede (VPN, Docker, Ethernet + Wi-Fi)

Se a máquina anfitriã tiver VPN, adaptadores Docker ou múltiplas placas de rede, o IP exibido primeiro pode não ser o da rede Wi-Fi dos colegas.

- No lobby, use o seletor de interface de rede para escolher o IP correto antes de compartilhar o QR Code.
- Ou fixe o IP desejado na inicialização: `HOST_IP=192.168.0.105 pnpm start`.

### 4. Porta 3000 já em uso

Defina outra porta no `.env` ou na linha de comando:

```bash
PORT=3001 pnpm start
```
