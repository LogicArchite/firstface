@echo off
chcp 65001 >nul
title Package for another computer
cd /d "%~dp0"
echo ============================================
echo   Build a portable copy
echo ============================================
echo.
echo   1 = Zero-install  (bundled Node runtime, ~250MB unpacked, ~82MB zip)
echo   2 = With deps     (recipient needs Node.js installed)
echo   3 = Slim          (recipient needs Node.js + npm install)
echo.
set /p choice=Enter 1 / 2 / 3 and press Enter:
echo.
if "%choice%"=="1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\package-portable.ps1" -WithNodeModules -WithNodeRuntime
) else if "%choice%"=="2" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\package-portable.ps1" -WithNodeModules
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\package-portable.ps1"
)
echo.
pause
