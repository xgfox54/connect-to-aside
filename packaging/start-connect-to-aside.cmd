@echo off
setlocal
title Connect to Aside
"%~dp0runtime\node.exe" "%~dp0app\dist\cli.js" serve %*
echo.
echo Connect to Aside stopped.
pause
