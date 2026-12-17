@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   A TAVERNA - Inicializacao Local (LAN)
echo ==========================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado.
  echo Instale o Node.js 20+ LTS em: https://nodejs.org/
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 20 (
  echo [ERRO] Node.js 20+ e obrigatorio. Atualize em: https://nodejs.org/
  pause
  exit /b 1
)

where pnpm >nul 2>nul
if errorlevel 1 (
  echo [AVISO] pnpm nao encontrado. Tentando ativar via corepack...
  where corepack >nul 2>nul
  if not errorlevel 1 (
    call corepack enable >nul 2>nul
    call corepack prepare pnpm@9.15.9 --activate >nul 2>nul
  )
)

where pnpm >nul 2>nul
if errorlevel 1 (
  echo [ERRO] pnpm nao encontrado.
  echo Instale com: npm install -g pnpm
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    copy /Y ".env.example" ".env" >nul
    echo [INFO] Arquivo .env criado a partir de .env.example.
  )
)

if not exist "data" mkdir data

if not exist "node_modules" (
  echo [INFO] Instalando dependencias com pnpm install...
  call pnpm install
  if errorlevel 1 (
    echo [ERRO] Falha ao instalar dependencias.
    pause
    exit /b 1
  )
)

set NEED_BUILD=0
if "%~1"=="--rebuild" set NEED_BUILD=1
if not exist "apps\server\dist\index.js" set NEED_BUILD=1
if not exist "apps\web\dist\index.html" set NEED_BUILD=1

if "%NEED_BUILD%"=="1" (
  echo [INFO] Compilando frontend e servidor...
  call pnpm build
  if errorlevel 1 (
    echo [ERRO] Falha na compilacao do projeto.
    pause
    exit /b 1
  )
)

echo [INFO] Iniciando servidor A Taverna (migracoes SQLite aplicadas automaticamente)...
call pnpm start
if errorlevel 1 (
  echo [ERRO] O servidor foi encerrado com erro.
  pause
  exit /b 1
)
