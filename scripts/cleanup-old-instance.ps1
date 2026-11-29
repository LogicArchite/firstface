# 停用残留的旧实例服务，并核对 D 盘 / 目录状态
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host; exit 1 }

$log = Join-Path $PSScriptRoot 'cleanup-old-instance.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 清理旧实例残留 ===' -Encoding UTF8

Say '1) 停用残留服务（程序已被删除，服务无意义）'
foreach ($n in @('MSSQLSERVER', 'SQLSERVERAGENT', 'SQLTELEMETRY')) {
  $s = Get-Service $n -ErrorAction SilentlyContinue
  if (-not $s) { Say ('    ' + $n + ' 不存在'); continue }
  if ($s.Status -ne 'Stopped') {
    try { Stop-Service $n -Force -ErrorAction Stop } catch { Say ('    停止失败: ' + $_.Exception.Message) }
  }
  try {
    Set-Service $n -StartupType Disabled -ErrorAction Stop
    Say ('    ' + $n + ' -> 已设为 Disabled')
  } catch { Say ('    ' + $n + ' 设置失败: ' + $_.Exception.Message) }
}

Say ''
Say '2) 核对目录'
$mssql = 'D:\shujuku5\MSSQL15.MSSQLSERVER\MSSQL'
Say ('    ' + $mssql + ' 存在: ' + (Test-Path -LiteralPath $mssql))
if (Test-Path -LiteralPath $mssql) {
  Get-ChildItem -LiteralPath $mssql -Force -ErrorAction SilentlyContinue | ForEach-Object {
    $size = ''
    if ($_.PSIsContainer) {
      $s2 = (Get-ChildItem -LiteralPath $_.FullName -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum)
      $size = '  ' + [math]::Round($s2.Sum / 1MB, 1) + ' MB / ' + $s2.Count + ' 文件'
    }
    Say ('    ' + $_.Mode + ' ' + $_.Name + $size)
  }
}
Say ('    Binn 存在: ' + (Test-Path -LiteralPath (Join-Path $mssql 'Binn')))

Say ''
Say '3) D 盘容量'
try {
  $d = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='D:'" -ErrorAction Stop
  Say ('    总容量: ' + [math]::Round($d.Size / 1GB, 1) + ' GB   可用: ' + [math]::Round($d.FreeSpace / 1GB, 1) + ' GB')
} catch { Say ('    读取失败: ' + $_.Exception.Message) }

Say ''
Say '4) 其他仍引用该实例注册表的项'
$hits = @()
Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Services' -ErrorAction SilentlyContinue | ForEach-Object {
  $ip = (Get-ItemProperty $_.PSPath -Name ImagePath -ErrorAction SilentlyContinue).ImagePath
  if ($ip -and $ip -like '*MSSQL15*') { $hits += ($_.PSChildName + '  ->  ' + $ip) }
}
if ($hits) { $hits | ForEach-Object { Say ('    ' + $_) } } else { Say '    无' }

Say ''
Say '完成。'
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
