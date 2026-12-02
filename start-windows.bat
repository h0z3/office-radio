@echo off
title office-radio
rem pushd also works when the folder is on a network share (\\server\share\...).
pushd "%~dp0"

rem Tools in .\bin win over the ones installed on the system.
set "PATH=%CD%\bin;%PATH%"
set "NODE=node"
if exist "%CD%\bin\node.exe" set "NODE=%CD%\bin\node.exe"

rem Open the player page once the server is up.
start "" /b cmd /c "timeout /t 2 >nul & start http://localhost:3240/player"
"%NODE%" server.js
pause
popd
