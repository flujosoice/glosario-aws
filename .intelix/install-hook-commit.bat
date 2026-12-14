@echo off
REM Instalador de los hooks prepare-commit-msg y commit-msg (ID de rama + Seguridad de Intelix).
REM Ejecutar una vez por clon. Doble clic o desde CMD.
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   Instalar hooks Git - INTELIX (ID de rama + Seguridad)
echo ============================================================
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js no encontrado. Instala Node.js 24+ desde https://nodejs.org
  pause & exit /b 1
)
node scripts/git-flow/install-hook-commit.cjs
echo.
pause
