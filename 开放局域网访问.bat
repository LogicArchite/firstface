@echo off
chcp 65001 >nul
title Allow LAN access (TCP 4000)

rem second run after elevation: jump straight to work, avoids a relaunch loop
if "%~1"=="--elevated" goto run

powershell -NoProfile -Command "if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { exit 1 }"
if errorlevel 1 (
  echo.
  echo Requesting administrator rights...
  echo Please click YES on the User Account Control dialog.
  echo.
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '--elevated' -Verb RunAs"
  echo.
  echo If no dialog appeared, this system blocks elevation. Do it manually:
  echo   1. Start menu - type PowerShell - right click - Run as administrator
  echo   2. Run:  powershell -ExecutionPolicy Bypass -File "%~dp0scripts\firewall-open.ps1"
  echo.
  pause
  exit /b
)

:run
echo.
echo Opening Windows Firewall inbound rule for TCP 4000 ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\firewall-open.ps1" -Port 4000
echo.
echo Done. Other computers / phones on the same LAN can now open the listed address.
echo This rule is permanent: you only need to run it once.
echo.
pause
