@echo off
chcp 65001 >nul
title Open homework database (SQLite)

set "ROOT=%~dp0"
set "VIEWER=%ROOT%tools\dbbrowser\DB Browser for SQLite.exe"
set "DB=%ROOT%storage\dev.sqlite"

if not exist "%VIEWER%" (
  echo.
  echo [ERROR] DB Browser not found.
  echo Run this once:  node scripts\get-sqlite-browser.mjs
  echo.
  pause
  exit /b 1
)

if not exist "%DB%" (
  echo.
  echo [ERROR] database file not found: %DB%
  echo.
  pause
  exit /b 1
)

echo ============================================================
echo    DB Browser for SQLite
echo ============================================================
echo.
echo   1 = open the LIVE database   (can edit; may be locked by the running service)
echo   2 = open a SNAPSHOT copy     (read-only in practice, always safe)
echo.
set /p choice=Enter 1 or 2 then press Enter [1]:

if "%choice%"=="2" goto snapshot

echo.
echo Opening live database: %DB%
echo If it reports "database is locked", stop the service first:
echo    schtasks /end /tn HomeworkSubmitSystem
echo.
start "" "%VIEWER%" "%DB%"
exit /b 0

:snapshot
echo.
echo Creating a consistent snapshot ...
for /f "usebackq delims=" %%p in (`node "%ROOT%scripts\db-snapshot.mjs" 2^>nul`) do set "SNAP=%%p"
if not exist "%SNAP%" (
  echo [ERROR] snapshot failed.
  pause
  exit /b 1
)
echo Snapshot: %SNAP%
echo.
start "" "%VIEWER%" "%SNAP%"
exit /b 0
