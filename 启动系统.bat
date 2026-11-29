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

if not exist web\dist (
  echo First run: building frontend, please wait...
  call npm run build
  echo.
)

rem wait until the server is listening, then open the browser
start "" powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){try{$c=New-Object Net.Sockets.TcpClient('127.0.0.1',4000);$c.Close();Start-Process 'http://localhost:4000';break}catch{Start-Sleep -Seconds 1}}"

node server\src\index.js

echo.
echo Server stopped. Press any key to close.
pause >nul
