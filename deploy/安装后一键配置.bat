@echo off
chcp 65001 >nul
title Configure SQL Server after install

if "%~1"=="--elevated" goto run

powershell -NoProfile -Command "if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { exit 1 }"
if errorlevel 1 (
  echo.
  echo Requesting administrator rights...
  echo Please click YES on the User Account Control dialog.
  echo.
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '--elevated' -Verb RunAs"
  echo.
  echo If no window appeared, open PowerShell as administrator and run:
  echo   powershell -ExecutionPolicy Bypass -File "%~dp0..\scripts\post-install-sqlserver.ps1"
  echo.
  pause
  exit /b
)

:run
echo.
echo Which instance did you install?
echo   - press Enter for the DEFAULT instance (MSSQLSERVER, port 1433)
echo   - type SQLEXPRESS for a named instance (will use port 14330)
echo.
set "INST="
set /p INST=Instance name [MSSQLSERVER]:
if "%INST%"=="" set "INST=MSSQLSERVER"

echo.
echo Configuring instance: %INST%
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\post-install-sqlserver.ps1" -Instance %INST%
echo.
pause
