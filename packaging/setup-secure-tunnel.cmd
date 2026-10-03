@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0secure-tunnel\setup-secure-tunnel.ps1"
pause