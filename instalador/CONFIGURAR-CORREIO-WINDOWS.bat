@echo off
rem Duplo clique (no servidor): configura o correio (SMTP) em todos os sistemas da Gestao instalados e reinicia-os.
rem Sem ele nenhum e-mail sai (avisos ao Comandante, respostas aos visitantes, notificacoes por e-mail).
chcp 65001 >NUL
title Configurar o correio dos sistemas
cd /d "%~dp0"
net session >NUL 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\configurar-correio.ps1"
echo.
pause
