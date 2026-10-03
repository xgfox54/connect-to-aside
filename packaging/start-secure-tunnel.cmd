@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0secure-tunnel\run-secure-tunnel.ps1"
echo.
echo Secure MCP Tunnel stopped.
pause