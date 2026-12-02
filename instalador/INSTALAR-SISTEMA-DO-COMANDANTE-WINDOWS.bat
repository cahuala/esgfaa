@echo off
rem Duplo clique: instala (ou actualiza) o Sistema do Comandante neste servidor (rede interna da Escola; so a conta do Comandante entra).
chcp 65001 >NUL
title Instalacao - Sistema do Comandante
cd /d "%~dp0"
net session >NUL 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\instalar-gestao.ps1" -Sistema comandante
if %errorlevel% neq 0 (
  echo.
  echo A instalacao falhou. Veja o ficheiro ERRO-INSTALACAO-COMANDANTE-*.txt na pasta registos do pendrive.
) else (
  echo.
  echo Pronto. Pode fechar esta janela.
)
pause
