# Guia de Instalação e Execução — A Taverna

## Requisitos do Ambiente (Apenas na Máquina Anfitriã)

- **Node.js** 20+ LTS (testado também em Node 26).
- **pnpm** 9+.
- Os demais jogadores na rede local **não precisam instalar nada** — basta um navegador atualizado no computador ou celular.

## Instalação Rápida

```bash
git clone <repositorio> a-taverna
cd a-taverna
cp .env.example .env
pnpm install
```

## Comandos Disponíveis

| Comando | Descrição |
|---|---|
| `pnpm dev` | Inicia servidor backend e frontend Vite em modo de desenvolvimento |
| `pnpm build` | Compila frontend (`apps/web/dist`) e backend (`apps/server/dist`) |
| `pnpm start` | Inicia o servidor de produção local servindo Web + Socket.IO na mesma porta |
| `pnpm test` | Executa a suíte de testes unitários e de integração (Vitest) |
| `pnpm test:e2e` | Executa testes E2E multiplayer (Playwright — Fase 8) |
| `pnpm simulate` | Executa o simulador headless de balanceamento (Fase 3) |
| `pnpm lint` | Verifica estilo e regras estáticas com ESLint |
| `pnpm typecheck` | Executa verificação de tipos TypeScript em todos os pacotes |

## Acesso pela Rede Local (LAN)

1. Inicie o servidor com `pnpm dev` ou `pnpm start`.
2. O servidor escuta em `0.0.0.0:3000` (configurável via `PORT` e `HOST` no `.env`).
3. Compartilhe o endereço IPv4 exibido no terminal (ex.: `http://192.168.0.105:3000`) ou o QR Code exibido no lobby.

## Solução de Problemas em LAN

- **Firewall (macOS / Windows / Linux)**: permita conexões de entrada TCP na porta `3000` (ou a porta configurada em `PORT`) para o processo Node.js.
- **Isolamento de Wi-Fi (AP Isolation)**: redes corporativas ou de convidados às vezes bloqueiam comunicação direta entre clientes Wi-Fi. Se o celular não alcançar o IP da máquina anfitriã, verifique se ambos estão na mesma sub-rede sem isolamento de clientes.
- **Múltiplas interfaces de rede (VPN, Docker, Ethernet + Wi-Fi)**: escolha o IP da interface conectada à mesma rede local dos jogadores.
