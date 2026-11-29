# 用安装介质修复 SQL Server 2025 的 SQLEXPRESS 实例，然后启动并验证
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host '按回车退出'; exit 1 }

$log = Join-Path $PSScriptRoot 'repair-2025.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 修复 SQLEXPRESS (2025) ===' -Encoding UTF8

# 1) 找介质里的 setup.exe
$mediaRoots = @('C:\SQL2025\Express_CHS', 'C:\SQL2025')
$setup = $null
foreach ($m in $mediaRoots) {
  if (Test-Path -LiteralPath $m) {
    Say ('介质目录存在: ' + $m)
    Get-ChildItem -LiteralPath $m -ErrorAction SilentlyContinue | ForEach-Object { Say ('    ' + $_.Mode + ' ' + $_.Name) }
    $setup = Get-ChildItem -LiteralPath $m -Recurse -Filter 'setup.exe' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
    if ($setup) { break }
  }
}

if (-not $setup) {
  Say '没找到介质里的 setup.exe，改用 bootstrap 的 setup.exe'
  $msRoot = 'C:\Program Files\Microsoft SQL Server'
  $setup = Get-ChildItem -LiteralPath $msRoot -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'Setup Bootstrap' } |
    Where-Object { Test-Path -LiteralPath $_ } |
    ForEach-Object { Get-ChildItem -LiteralPath $_ -Directory -ErrorAction SilentlyContinue } |
    ForEach-Object { Join-Path $_.FullName 'setup.exe' } |
    Where-Object { Test-Path -LiteralPath $_ } |
    Sort-Object -Descending | Select-Object -First 1
}
if (-not $setup) { Say '找不到任何 setup.exe，无法修复'; if (-not $NoPause) { Read-Host }; exit 1 }
Say ('使用 setup: ' + $setup)

# 2) 执行修复
$args = @('/ACTION=REPAIR', '/INSTANCENAME=SQLEXPRESS', '/QS', '/IACCEPTSQLSERVERLICENSETERMS')
# 从介质目录运行 SETUP.EXE 本身就等于使用该介质，REPAIR 不接受 MEDIAPATH 参数
Say ('参数: ' + ($args -join ' '))
Say '开始修复（10-25 分钟，请勿关闭窗口）...'
try {
  $p = Start-Process -FilePath $setup -ArgumentList $args -Wait -PassThru
  Say ('setup.exe 退出码: ' + $p.ExitCode)
} catch { Say ('调用失败: ' + $_.Exception.Message) }

# 3) Summary
foreach ($s in @(
  'C:\Program Files\Microsoft SQL Server\170\Setup Bootstrap\Log\Summary.txt',
  'C:\Program Files\Microsoft SQL Server\160\Setup Bootstrap\Log\Summary.txt',
  'C:\Program Files\Microsoft SQL Server\150\Setup Bootstrap\Log\Summary.txt'
)) {
  if (Test-Path -LiteralPath $s) {
    Say ('--- ' + $s + ' 末尾 25 行 ---')
    Get-Content -LiteralPath $s -Tail 25 -ErrorAction SilentlyContinue | ForEach-Object { Say ('    ' + $_) }
    break
  }
}

# 4) 启动并验证
Say '--- 启动 SQLEXPRESS ---'
try {
  $svc = Get-Service 'MSSQL$SQLEXPRESS' -ErrorAction Stop
  if ($svc.Status -ne 'Stopped') { Stop-Service 'MSSQL$SQLEXPRESS' -Force; $svc.WaitForStatus('Stopped','00:01:00') }
  Start-Service 'MSSQL$SQLEXPRESS' -ErrorAction Stop
  $deadline = (Get-Date).AddSeconds(120)
  do { Start-Sleep -Seconds 2; $svc.Refresh() } while ($svc.Status -ne 'Running' -and (Get-Date) -lt $deadline)
  $svc.Refresh()
  Say ('服务状态: ' + $svc.Status)
  if ($svc.Status -eq 'Running') {
    $port = Test-NetConnection -ComputerName 127.0.0.1 -Port 14330 -InformationLevel Quiet -WarningAction SilentlyContinue
    Say ('14330 监听: ' + $port)
  } else {
    Say '--- ERRORLOG 末尾 25 行 ---'
    $err = 'C:\Program Files\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQL\Log\ERRORLOG'
    if (Test-Path -LiteralPath $err) { Get-Content -LiteralPath $err -Tail 25 | ForEach-Object { Say ('    ' + $_) } }
  }
} catch { Say ('启动失败: ' + $_.Exception.Message) }

Write-Host ''
Write-Host ('完成，日志: ' + $log) -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
