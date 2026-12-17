#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "=========================================="
echo "  A TAVERNA - Inicializacao Local (LAN)"
echo "=========================================="

# 1. Verificar Node.js >= 20
if ! command -v node >/dev/null 2>&1; then
  echo "[ERRO] Node.js nao encontrado."
  echo "Instale o Node.js 20+ LTS em: https://nodejs.org/"
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "[ERRO] Node.js v20+ e obrigatorio (versao atual: $(node -v))."
  echo "Atualize em: https://nodejs.org/"
  exit 1
fi

# 2. Verificar pnpm
if ! command -v pnpm >/dev/null 2>&1; then
  echo "[AVISO] pnpm nao encontrado. Tentando ativar via corepack..."
  if command -v corepack >/dev/null 2>&1; then
    corepack enable >/dev/null 2>&1 || true
    corepack prepare pnpm@9.15.9 --activate >/dev/null 2>&1 || true
  fi
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "[ERRO] pnpm nao encontrado."
  echo "Instale com: npm install -g pnpm"
  exit 1
fi

# 3. Garantir arquivo .env e pasta data/
if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp .env.example .env
  echo "[INFO] Arquivo .env criado a partir de .env.example."
fi

mkdir -p data

# 4. Instalar dependencias se necessario
if [ ! -d "node_modules" ]; then
  echo "[INFO] Instalando dependencias com pnpm install..."
  pnpm install
fi

# 5. Compilar aplicacao se necessario (ou com --rebuild)
REBUILD="${1:-}"
if [ "$REBUILD" = "--rebuild" ] || [ ! -f "apps/server/dist/index.js" ] || [ ! -f "apps/web/dist/index.html" ]; then
  echo "[INFO] Compilando frontend e servidor..."
  pnpm build
fi

echo "[INFO] Iniciando servidor A Taverna (migrações SQLite aplicadas automaticamente)..."
exec pnpm start
