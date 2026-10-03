@echo off
setlocal
"%~dp0runtime\node.exe" "%~dp0app\dist\cli.js" admin
if errorlevel 1 pause
