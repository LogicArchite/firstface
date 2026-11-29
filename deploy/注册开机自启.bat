@echo off
chcp 65001 >nul
title Install auto start (runs at every boot)

rem second run after elevation
if "%~1"=="--elevated" goto run

powershell -NoProfile -Command "if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { exit 1 }"
if errorlevel 1 (
  echo.
  echo Requesting administrator rights...
  echo Please click YES on the User Account Control dialog.
  echo.
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '--elevated' -Verb RunAs"
  echo.
  echo If no dialog appeared, open PowerShell as administrator and run this file again.
  echo.
  pause
  exit /b
)

:run
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\install-autostart.ps1"
