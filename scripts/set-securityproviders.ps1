# 直接把 SecurityProviders 写成正确的值（避免拼接逻辑出错）
# 默认写入 Windows 标准值：msapsspc.dll, schannel.dll, digest.dll, msnsspc.dll
param(
  [string]$Value = 'msapsspc.dll, schannel.dll, digest.dll, msnsspc.dll',
  [switch]$NoPause
)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host '需要管理员权限：请右键对应 bat → 以管理员身份运行。' -ForegroundColor Yellow
  Read-Host '按回车退出'
  exit 1
}

$log = Join-Path $PSScriptRoot 'fix-securityproviders.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}

$key = 'HKLM:\SYSTEM\CurrentControlSet\Control\SecurityProviders'
Say ("修改前: [" + (Get-ItemProperty -Path $key -ErrorAction SilentlyContinue).SecurityProviders + "]")
Say ("目标值: [" + $Value + "]")

try {
  Set-ItemProperty -Path $key -Name SecurityProviders -Value $Value -Type String -ErrorAction Stop
} catch {
  Say ('写入失败: ' + $_.Exception.Message)
  if (-not $NoPause) { Read-Host '按回车退出' }
  exit 1
}

$after = (Get-ItemProperty -Path $key -ErrorAction SilentlyContinue).SecurityProviders
Say ("写入后读回: [" + $after + "]")
if ($after -ne $Value) {
  Say '警告：读回值与目标值不一致！'
}

# 重启 SQL Server 验证
Say '--- 尝试重启 SQL Server 服务 ---'
$svc = Get-Service MSSQLSERVER -ErrorAction SilentlyContinue
if ($svc) {
  try {
    if ($svc.Status -ne 'Stopped') { Stop-Service MSSQLSERVER -Force -ErrorAction Stop; $svc.WaitForStatus('Stopped', '00:01:00') }
    Start-Service MSSQLSERVER -ErrorAction Stop
    $deadline = (Get-Date).AddSeconds(90)
    do { Start-Sleep -Seconds 2; $svc.Refresh() } while ($svc.Status -ne 'Running' -and (Get-Date) -lt $deadline)
    $svc.Refresh()
    Say ('服务状态: ' + $svc.Status)
    if ($svc.Status -eq 'Running') {
      $port = Test-NetConnection -ComputerName 127.0.0.1 -Port 1433 -InformationLevel Quiet -WarningAction SilentlyContinue
      Say ('1433 监听: ' + $port)
      $cs = "Server=127.0.0.1,1433;User Id=hw_app;Password=HwApp#ChangeMe;Database=renzihao;TrustServerCertificate=True;Connect Timeout=15"
      try {
        $conn = New-Object System.Data.SqlClient.SqlConnection $cs
        $conn.Open()
        $cmd = $conn.CreateCommand(); $cmd.CommandText = 'SELECT COUNT(*) FROM sys.tables'
        Say ('SQL 账号连接成功，renzihao 表数: ' + $cmd.ExecuteScalar())
        $conn.Close()
      } catch { Say ('SQL 账号连接失败: ' + $_.Exception.Message) }
    } else {
      Say '服务仍未启动：需要重启电脑让 LSA 重新加载安全提供程序。'
    }
  } catch { Say ('启动失败: ' + $_.Exception.Message) }
} else {
  Say '找不到 MSSQLSERVER 服务'
}

Write-Host ''
Write-Host '完成。' -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
