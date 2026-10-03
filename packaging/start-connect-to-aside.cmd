@echo off
setlocal
title connect to aside
"%~dp0runtime\node.exe" "%~dp0app\dist\cli.js" serve %*
echo.
echo connect to aside stopped.
pause
