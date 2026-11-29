# 系统级修复：sfc / DISM / winsock 重置，用于修复被破坏的系统组件
# 修完后需要重启，再测 SQL Server 能否启动
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host; exit 1 }

$log = Join-Path $PSScriptRoot 'system-repair.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 系统组件修复 ===' -Encoding UTF8
Say ('开始时间: ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))

# 1) SFC
Say ''
Say '========== 1/3  sfc /scannow（修复系统文件，约 10-20 分钟）=========='
$out = & cmd /c "sfc /scannow 2>&1"
$out | ForEach-Object { Say ('    ' + $_) }
$result = $out | Select-String -Pattern '验证|修复|损坏|Windows Resource Protection' | Select-Object -First 6
Say '--- SFC 结论 ---'
$result | ForEach-Object { Say ('    ' + $_.Line.Trim()) }

# 2) DISM RestoreHealth
Say ''
Say '========== 2/3  DISM /Online /Cleanup-Image /RestoreHealth（约 15-30 分钟）=========='
& cmd /c "DISM /Online /Cleanup-Image /RestoreHealth 2>&1" | ForEach-Object { Say ('    ' + $_) }

# 3) Winsock / IP 重置
Say ''
Say '========== 3/3  netsh winsock reset + netsh int ip reset =========='
& cmd /c "netsh winsock reset 2>&1" | ForEach-Object { Say ('    ' + $_) }
& cmd /c "netsh int ip reset 2>&1" | ForEach-Object { Say ('    ' + $_) }
& cmd /c "ipconfig /flushdns 2>&1" | ForEach-Object { Say ('    ' + $_) }

Say ''
Say '修复流程结束。请重启电脑，然后运行 test-np-only 或直接启动 SQLEXPRESS 验证。'
Say ('结束时间: ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
