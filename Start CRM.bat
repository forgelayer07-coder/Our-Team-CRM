@echo off
title ForgeLayer Team CRM
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 24 is needed. Install it from https://nodejs.org & pause & exit /b 1)
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep 2; Start-Process 'http://localhost:4100'"
node --disable-warning=ExperimentalWarning server.mjs
pause
