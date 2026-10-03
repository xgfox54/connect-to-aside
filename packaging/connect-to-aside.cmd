@echo off
setlocal
"%~dp0runtime\node.exe" "%~dp0app\dist\cli.js" %*
exit /b %ERRORLEVEL%
