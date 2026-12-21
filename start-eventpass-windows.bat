@echo off
setlocal
title EventPass - local demo
set "APP=%USERPROFILE%\eventpass-local"
echo.
echo  EventPass local demo - starting...
where node >nul 2>nul || ( echo  Node.js is not installed. & start "" https://nodejs.org/en/download & pause & exit /b 1 )
if not exist "%APP%\package.json" (
  echo  Downloading EventPass from GitHub...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $z=Join-Path $env:TEMP 'eventpass.zip'; $u=Join-Path $env:TEMP 'eventpass-unzip'; Invoke-WebRequest 'https://github.com/Manideep711/event-pass/archive/refs/heads/main.zip' -OutFile $z; if (Test-Path $u) { Remove-Item -Recurse -Force $u }; Expand-Archive -Force $z $u; Move-Item (Join-Path $u 'event-pass-main') $env:APP"
)
cd /d "%APP%"
echo [%date% %time%] starter v2 > starter-log.txt
node -v >> starter-log.txt 2>&1
call npm -v >> starter-log.txt 2>&1
if not exist node_modules (
  echo  Installing - first time takes a few minutes...
  call npm install >> starter-log.txt 2>&1
)
echo --- setup:local >> starter-log.txt
call npm run setup:local >> starter-log.txt 2>&1
echo --- stopping anything old on port 5173 >> starter-log.txt
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":5173" ^| findstr "LISTENING"') do taskkill /PID %%p /F >> starter-log.txt 2>&1
echo --- starting dev server >> starter-log.txt
start "EventPass server (keep open)" /min cmd /c "npm run dev > dev-log.txt 2>&1"
echo  Starting the app server...
if exist demo-links.html del demo-links.html
echo --- seed >> starter-log.txt
call npm run seed >> starter-log.txt 2>&1
if exist demo-links.html (
  echo --- opened demo >> starter-log.txt
  start "" "%APP%\demo-links.html"
  echo.
  echo  EventPass is running at http://localhost:5173
  echo  Your browser should have opened. Keep the minimised "EventPass server" window open.
) else (
  echo --- seed failed >> starter-log.txt
  echo  Something went wrong - details are in %APP%\starter-log.txt and dev-log.txt
)
echo.
pause
