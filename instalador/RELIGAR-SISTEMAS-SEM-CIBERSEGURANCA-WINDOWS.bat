@echo off
rem Duplo clique (no servidor): se a Cibersegurança nao estiver a funcionar, volta a ligar os sistemas directamente
rem (o Pessoal com a Gestao Escolar, a Biblioteca e o Site). Nao mexe em dados.
chcp 65001 >NUL
title Religar os sistemas sem a Ciberseguranca
cd /d "%~dp0"
net session >NUL 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\religar-sem-ciberseguranca.ps1"
echo.
pause
