@echo off
chcp 65001 >nul
title Fix Windows TLS security provider (schannel)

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
  echo   powershell -ExecutionPolicy Bypass -File "%~dp0..\scripts\fix-securityproviders.ps1"
  echo.
  pause
  exit /b
)

:run
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\fix-securityproviders.ps1"
