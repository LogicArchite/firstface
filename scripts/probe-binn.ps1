# 检查 SQL Server Binn 目录组件完整性（需要管理员权限）
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限' -ForegroundColor Yellow; Read-Host '按回车退出'; exit 1 }

$log = Join-Path $PSScriptRoot 'probe-binn.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== Binn 组件检查 ===' -Encoding UTF8

$binn = 'D:\shujuku5\MSSQL15.MSSQLSERVER\MSSQL\Binn'
Say ('Binn: ' + $binn + ' 存在=' + (Test-Path -LiteralPath $binn))
if (Test-Path -LiteralPath $binn) {
  $files = Get-ChildItem -LiteralPath $binn -File -ErrorAction SilentlyContinue
  Say ('文件总数: ' + ($files | Measure-Object).Count + '  总大小: ' + [math]::Round((($files | Measure-Object Length -Sum).Sum / 1MB), 1) + ' MB')
  Say '--- 关键组件是否存在 ---'
  foreach ($n in @('sqlservr.exe', 'SQLOS.dll', 'sni.dll', 'SniSsl.dll', 'sqldk.dll', 'SqlServerSpatial140.dll', 'Resources')) {
    $p = if ($n -eq 'Resources') { Join-Path $binn $n } else { Join-Path $binn $n }
    Say ('    ' + $n + ' -> ' + (Test-Path -LiteralPath $p))
  }
  Say '--- 名字里带 sni / ssl / crypto 的文件 ---'
  $files | Where-Object { $_.Name -match 'sni|ssl|crypt|schan' } | Select-Object -First 20 | ForEach-Object { Say ('    ' + $_.Name + '  ' + $_.Length) }
  Say '--- 目录里所有 dll 数量 ---'
  Say ('    ' + ($files | Where-Object { $_.Extension -eq '.dll' } | Measure-Object).Count)
}

# 也看看实例根目录
$root = 'D:\shujuku5\MSSQL15.MSSQLSERVER\MSSQL'
Say '--- 实例根目录 ---'
Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue | ForEach-Object { Say ('    ' + $_.Name) }

Write-Host ''
Write-Host '检查完成，结果在 scripts\probe-binn.log' -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
