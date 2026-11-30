@echo off
rem Duplo clique (no servidor): mostra o endereco certo do painel de cada sistema instalado (Gestao Escolar,
rem Gestao do Site, Biblioteca, Ciberseguranca) e, se pedir, da uma palavra-passe nova ao administrador.
chcp 65001 >NUL
title Entrar nos sistemas da ESG
cd /d "%~dp0"
net session >NUL 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\entrar-no-sistema.ps1"
echo.
pause
