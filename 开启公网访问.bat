@echo off
chcp 65001 >nul
title Public access via Cloudflare Tunnel
cd /d "%~dp0"

if not exist tools\cloudflared.exe (
  echo First run: downloading cloudflared, please wait...
  node scripts\get-cloudflared.mjs
  echo.
)

echo Starting tunnel. Keep this window open.
echo Press Ctrl+C to stop the public access.
echo.
node scripts\tunnel.mjs

echo.
pause
