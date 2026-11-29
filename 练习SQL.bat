@echo off
chcp 65001 >nul
title SQL Practice Database

set "ROOT=%~dp0"
set "VIEWER=%ROOT%tools\dbbrowser\DB Browser for SQLite.exe"
set "DB=%ROOT%practice\practice.sqlite"

if not exist "%VIEWER%" (
  echo [ERROR] DB Browser not found. Run: node scripts\get-sqlite-browser.mjs
  pause
  exit /b 1
)
if not exist "%DB%" (
  echo [ERROR] practice.sqlite not found. Run: node scripts\make-practice-db.mjs
  pause
  exit /b 1
)

echo Opening practice database...
echo   %DB%
echo.
echo Tips:
echo   - Use the "Execute SQL" tab to run your own SQL
echo   - Table practice: CREATE TABLE / ALTER TABLE / DROP TABLE
echo   - This file is separate from the website database, feel free to break it
echo.
start "" "%VIEWER%" "%DB%"
