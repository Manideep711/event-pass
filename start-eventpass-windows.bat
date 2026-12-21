@echo off
setlocal
title EventPass - local demo
echo.
echo  EventPass local demo
echo  ====================
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is not installed. Opening nodejs.org - install the LTS version, then run this again.
  start "" https://nodejs.org/en/download
  pause
  exit /b 1
)
set "APP=%USERPROFILE%\eventpass-local"
if not exist "%APP%\package.json" (
  echo  Downloading EventPass from GitHub...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $z=Join-Path $env:TEMP 'eventpass.zip'; $u=Join-Path $env:TEMP 'eventpass-unzip'; Invoke-WebRequest 'https://github.com/Manideep711/event-pass/archive/refs/heads/main.zip' -OutFile $z; if (Test-Path $u) { Remove-Item -Recurse -Force $u }; Expand-Archive -Force $z $u; Move-Item (Join-Path $u 'event-pass-main') $env:APP"
  if errorlevel 1 ( echo  Download failed. & pause & exit /b 1 )
)
cd /d "%APP%"
if not exist node_modules (
  echo  Installing - first time takes a few minutes...
  call npm install
  if errorlevel 1 ( echo  npm install failed. & pause & exit /b 1 )
)
call npm run setup:local
if not exist demo-links.html (
  start "EventPass - adding demo event" cmd /c "npm run seed && start "" "%APP%\demo-links.html""
) else (
  start "" "%APP%\demo-links.html"
)
echo.
echo  Starting EventPass at http://localhost:5173  (keep this window open; close it to stop)
call npm run dev
