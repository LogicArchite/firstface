# 修复 SQL Server 实例（补回缺失的 Binn 组件，如 SniSsl.dll）
# 需要管理员权限；大约 15-40 分钟
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限' -ForegroundColor Yellow; Read-Host '按回车退出'; exit 1 }

$log = Join-Path $PSScriptRoot 'repair-sqlserver.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 修复 SQL Server 实例 ===' -Encoding UTF8

$instance = 'MSSQLSERVER'

# 找 setup.exe
$setup = $null
$msRoot = 'C:\Program Files\Microsoft SQL Server'
if (Test-Path -LiteralPath $msRoot) {
  $setup = Get-ChildItem -LiteralPath $msRoot -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'Setup Bootstrap' } |
    Where-Object { Test-Path -LiteralPath $_ } |
    ForEach-Object { Get-ChildItem -LiteralPath $_ -Directory -ErrorAction SilentlyContinue } |
    ForEach-Object { Join-Path $_.FullName 'setup.exe' } |
    Where-Object { Test-Path -LiteralPath $_ } |
    Sort-Object -Descending | Select-Object -First 1
}
if (-not $setup) { Say '找不到 setup.exe'; if (-not $NoPause) { Read-Host }; exit 1 }
Say ('setup: ' + $setup)

# 记录修复前的 Binn 状态
$binn = 'D:\shujuku5\MSSQL15.MSSQLSERVER\MSSQL\Binn'
foreach ($n in @('sni.dll', 'SniSsl.dll')) {
  Say ('修复前 ' + $n + ': ' + (Test-Path -LiteralPath (Join-Path $binn $n)))
}

Say '开始修复（静默模式，可能 15-40 分钟，请勿关闭）...'
$proc = Start-Process -FilePath $setup -ArgumentList @(
  '/ACTION=REPAIR',
  "/INSTANCENAME=$instance",
  '/QS',
  '/IACCEPTSQLSERVERLICENSETERMS'
) -Wait -PassThru
Say ('setup.exe 退出码: ' + $proc.ExitCode)

# 修复后检查文件
foreach ($n in @('sni.dll', 'SniSsl.dll')) {
  Say ('修复后 ' + $n + ': ' + (Test-Path -LiteralPath (Join-Path $binn $n)))
}
$count = (Get-ChildItem -LiteralPath $binn -File -ErrorAction SilentlyContinue | Measure-Object).Count
Say ('修复后 Binn 文件数: ' + $count)

# Summary
foreach ($s in @(
  'C:\Program Files\Microsoft SQL Server\150\Setup Bootstrap\Log\Summary.txt'
)) {
  if (Test-Path -LiteralPath $s) {
    Say ('--- Summary.txt 末尾 20 行 ---')
    Get-Content -LiteralPath $s -Tail 20 -ErrorAction SilentlyContinue | ForEach-Object { Say ('    ' + $_) }
  }
}

# 尝试启动
Say '--- 启动 SQL Server ---'
try {
  $svc = Get-Service MSSQLSERVER -ErrorAction Stop
  if ($svc.Status -ne 'Stopped') { Stop-Service MSSQLSERVER -Force; $svc.WaitForStatus('Stopped','00:01:00') }
  Start-Service MSSQLSERVER -ErrorAction Stop
  $deadline = (Get-Date).AddSeconds(120)
  do { Start-Sleep -Seconds 2; $svc.Refresh() } while ($svc.Status -ne 'Running' -and (Get-Date) -lt $deadline)
  $svc.Refresh()
  Say ('服务状态: ' + $svc.Status)
  if ($svc.Status -eq 'Running') {
    $port = Test-NetConnection -ComputerName 127.0.0.1 -Port 1433 -InformationLevel Quiet -WarningAction SilentlyContinue
    Say ('1433 监听: ' + $port)
    try {
      $cs = "Server=127.0.0.1,1433;User Id=hw_app;Password=HwApp#ChangeMe;Database=renzihao;TrustServerCertificate=True;Connect Timeout=15"
      $conn = New-Object System.Data.SqlClient.SqlConnection $cs
      $conn.Open()
      $cmd = $conn.CreateCommand(); $cmd.CommandText = 'SELECT COUNT(*) FROM sys.tables'
      Say ('SQL 账号连接成功，renzihao 表数: ' + $cmd.ExecuteScalar())
      $conn.Close()
    } catch { Say ('SQL 账号连接失败: ' + $_.Exception.Message) }
  }
} catch { Say ('启动失败: ' + $_.Exception.Message) }

Write-Host ''
Write-Host ('修复流程结束，见 ' + $log) -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
