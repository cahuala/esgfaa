@echo off
rem Duplo clique (no servidor): diagnostico da ligacao entre o Pessoal e a Gestao Escolar (porque nao chegam os
rem docentes e os estudantes). Escreve um relatorio na pasta registos do pendrive. Nao muda nada.
chcp 65001 >NUL
title Diagnostico das ligacoes entre os sistemas
cd /d "%~dp0"
net session >NUL 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\diagnostico-ligacoes.ps1"
echo.
pause
