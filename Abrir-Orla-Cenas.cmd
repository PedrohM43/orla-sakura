@echo off
setlocal
set "ORLA=%~dp0release\Orla"
set "PAINEL=%ORLA%\painel\Orla.Painel.exe"
if not exist "%ORLA%\Orla.exe" goto incompleto
if not exist "%ORLA%\painel\org.orla.painel.cenas080.json" goto incompleto
if not exist "%PAINEL%" goto incompleto
if /i "%~1"=="--remover-registro" goto remover
start "" /wait "%PAINEL%" --register
if errorlevel 1 goto ocupado
start "Orla - Cenas" /wait /d "%ORLA%" "%ORLA%\Orla.exe" pessoal
exit /b %errorlevel%
:remover
start "" /wait "%PAINEL%" --unregister
exit /b %errorlevel%
:ocupado
echo Falha ao registrar o painel da previa. Confira se ja existe outra previa de Cenas.
pause
exit /b 1
:incompleto
echo A previa de Cenas ainda nao foi compilada nesta pasta.
pause
exit /b 2
