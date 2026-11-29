@echo off
chcp 65001 >nul
title Homework Submit System
cd /d "%~dp0"

echo ============================================
echo   Starting Homework Submit System
echo ============================================
echo.

if not exist node_modules (
  echo First run: installing dependencies, please wait...
  call npm install
  echo.
)

rem open the browser a few seconds later
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 4; Start-Process 'http://localhost:4000'"

node server\src\index.js

echo.
echo Server stopped. Press any key to close.
pause >nul
