#!/usr/bin/env bash
# Instalador de los hooks prepare-commit-msg y commit-msg (ID de rama + Seguridad de Intelix).
# Ejecutar una vez por clon: ./install-hook-commit.sh
set -e
cd "$(dirname "$0")"
echo '============================================================'
echo '  Instalar hooks Git - INTELIX (ID de rama + Seguridad)'
echo '============================================================'
if ! command -v node >/dev/null 2>&1; then
  echo '[ERROR] Node.js no encontrado. Instala Node.js 24+ desde https://nodejs.org'
  exit 1
fi
node scripts/git-flow/install-hook-commit.cjs
