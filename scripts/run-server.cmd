@echo off
rem Launcher used by the Windows scheduled task (no calling window, writes server.log)
cd /d "%~dp0.."

if exist "C:\Users\admin\nodejs\node.exe" (
  "C:\Users\admin\nodejs\node.exe" server\src\index.js 1>> server-run.log 2>> server-run.log
) else (
  node server\src\index.js 1>> server-run.log 2>> server-run.log
)
