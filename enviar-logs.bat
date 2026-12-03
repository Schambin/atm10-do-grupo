@echo off
rem Dois cliques aqui depois de um crash ou travamento: cria logs-modpack-*.zip na Area de Trabalho.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0enviar-logs.ps1"
echo.
pause
