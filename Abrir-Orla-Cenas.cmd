@echo off
if /i "%~1"=="--remover-registro" goto remover
call "%~dp0Abrir-Orla-Espacos.cmd"
exit /b %errorlevel%
:remover
call "%~dp0Abrir-Orla-Espacos.cmd" --remover-registro
exit /b %errorlevel%
