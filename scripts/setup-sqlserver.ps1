# 以管理员身份运行：启用 SQL Server TCP/IP 1433、开启混合验证、创建应用库与登录账号
# 仅修改本机 SQL Server 配置，不触碰其他数据
$ErrorActionPreference = 'Continue'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host '需要管理员权限：请右键 setup-sqlserver.bat → 以管理员身份运行。' -ForegroundColor Yellow
  Start-Sleep -Seconds 4
  exit 1
}

$log = Join-Path $PSScriptRoot 'setup-sqlserver.log'
function Log($msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Add-Content -Path $log -Value $line
  Write-Host $line
}
Set-Content -Path $log -Value "=== SQL Server 初始化开始 ==="

$DB_NAME = 'renzihao'
$DB_USER = 'hw_app'
$DB_PASS = 'HwApp#ChangeMe'

$instance = 'MSSQL15.MSSQLSERVER'
$base = "HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\$instance\MSSQLServer"
$tcp = "$base\SuperSocketNetLib\Tcp"

try {
  Log '1/5 启用 TCP/IP 协议（1433）'
  Set-ItemProperty -Path $tcp -Name Enabled -Value 1 -Type DWord
  foreach ($ip in @('IPAll', 'IP1', 'IP2')) {
    New-Item -Path "$tcp\$ip" -Force | Out-Null
    Set-ItemProperty -Path "$tcp\$ip" -Name Enabled -Value 1 -Type DWord
    Set-ItemProperty -Path "$tcp\$ip" -Name TcpPort -Value '1433' -Type String
    Set-ItemProperty -Path "$tcp\$ip" -Name TcpDynamicPorts -Value '' -Type String
  }
  Log '    TCP 已启用，端口 1433'

  Log '2/5 开启「SQL Server 和 Windows 身份验证模式」'
  Set-ItemProperty -Path $base -Name LoginMode -Value 2 -Type DWord

  Log '3/5 重启 MSSQLSERVER 服务（期间数据库短暂不可用）'
  $svc = Get-Service -Name 'MSSQLSERVER'
  if ($svc.Status -ne 'Stopped') {
    Log '    正在停止服务...'
    Stop-Service -Name 'MSSQLSERVER' -Force -ErrorAction Stop
    $svc.WaitForStatus('Stopped', '00:01:30')
  }
  Log '    正在启动服务（最多等 150 秒，改配置后首次启动会慢）...'
  Start-Service -Name 'MSSQLSERVER' -ErrorAction Stop
  $deadline = (Get-Date).AddSeconds(150)
  do {
    Start-Sleep -Seconds 2
    $svc.Refresh()
  } while ($svc.Status -ne 'Running' -and (Get-Date) -lt $deadline)
  $svc.Refresh()
  Log ('    服务状态: ' + $svc.Status)
  if ($svc.Status -ne 'Running') {
    throw ('服务未能在 150 秒内进入 Running（当前 ' + $svc.Status + '）')
  }
  $okPort = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 700
    if (Test-NetConnection -ComputerName 127.0.0.1 -Port 1433 -InformationLevel Quiet -WarningAction SilentlyContinue) {
      $okPort = $true
      break
    }
  }
  Log ('    1433 监听: ' + $okPort)
} catch {
  Log ('    失败: ' + $_.Exception.Message)
  $errlog = 'C:\Program Files\Microsoft SQL Server\MSSQL15.MSSQLSERVER\MSSQL\Log\ERRORLOG'
  if (Test-Path -LiteralPath $errlog) {
    Log '    --- SQL Server ERRORLOG 末尾 15 行 ---'
    Get-Content -LiteralPath $errlog -Tail 15 -ErrorAction SilentlyContinue | ForEach-Object { Log ('    ' + $_) }
  } else {
    Log ('    找不到 ERRORLOG: ' + $errlog)
  }
  try {
    Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Service Control Manager' } -MaxEvents 6 -ErrorAction Stop |
      Where-Object { $_.Message -like '*MSSQL*' } |
      ForEach-Object { Log ('    事件: ' + $_.TimeCreated.ToString('HH:mm:ss') + ' ' + ($_.Message -replace "`r?`n", ' ')) }
  } catch { }
}

Log '4/5 创建数据库与应用登录账号'
try {
  $cs = "Server=127.0.0.1,1433;Integrated Security=SSPI;Database=master;TrustServerCertificate=True;Connect Timeout=25"
  $conn = New-Object System.Data.SqlClient.SqlConnection $cs
  $conn.Open()
  Log '    以 Windows 身份连接成功'

  $cmd = $conn.CreateCommand()
  $cmd.CommandTimeout = 60
  $cmd.CommandText = "IF DB_ID(N'$DB_NAME') IS NULL CREATE DATABASE [$DB_NAME]"
  $cmd.ExecuteNonQuery() | Out-Null
  Log "    数据库 [$DB_NAME] 就绪"

  $cmd.CommandText = @"
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = '$DB_USER')
  CREATE LOGIN [$DB_USER] WITH PASSWORD = '$DB_PASS', CHECK_POLICY = OFF, CHECK_EXPIRATION = OFF;
ELSE
  ALTER LOGIN [$DB_USER] WITH PASSWORD = '$DB_PASS', CHECK_POLICY = OFF;
"@
  $cmd.ExecuteNonQuery() | Out-Null
  Log "    SQL 登录 [$DB_USER] 就绪"

  $cmd.CommandText = "USE [$DB_NAME];
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = '$DB_USER' AND type IN ('S','U'))
  CREATE USER [$DB_USER] FOR LOGIN [$DB_USER];
IF IS_ROLEMEMBER('db_owner', '$DB_USER') = 0
  ALTER ROLE db_owner ADD MEMBER [$DB_USER];"
  $cmd.ExecuteNonQuery() | Out-Null
  $conn.Close()
  Log "    [$DB_USER] 已加入 $DB_NAME 的 db_owner"

  Log '5/5 用 SQL 账号验证连接'
  $vcs = "Server=127.0.0.1,1433;User Id=$DB_USER;Password=$DB_PASS;Database=$DB_NAME;TrustServerCertificate=True;Connect Timeout=25"
  $v = New-Object System.Data.SqlClient.SqlConnection $vcs
  $v.Open()
  $vc = $v.CreateCommand()
  $vc.CommandText = "SELECT CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(50))"
  $ver = $vc.ExecuteScalar()
  $v.Close()
  Log "    SQL 账号连接成功，SQL Server 版本 $ver"
  Add-Content -Path $log -Value "=== 完成 ==="
} catch {
  Log ('    数据库初始化失败: ' + $_.Exception.Message)
}

# 6) 重启应用服务，让它重新读取配置并连上 SQL Server
Log '6/6 重启应用服务'
try {
  $task = Get-ScheduledTask -TaskName 'HomeworkSubmitSystem' -ErrorAction SilentlyContinue
  if ($task) {
    Stop-ScheduledTask -TaskName 'HomeworkSubmitSystem' -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    Start-ScheduledTask -TaskName 'HomeworkSubmitSystem'
    Log '    已重启计划任务 HomeworkSubmitSystem'
    $ok = $false
    for ($i = 0; $i -lt 12; $i++) {
      Start-Sleep -Seconds 2
      try {
        $res = Invoke-WebRequest -Uri 'http://127.0.0.1:4000/api/health' -UseBasicParsing -TimeoutSec 5
        if ($res.StatusCode -eq 200) { $db = ($res.Content | ConvertFrom-Json).db; Log ('    health 200, driver=' + $db.driver + ', target=' + $db.target); $ok = $true; break }
      } catch { }
    }
    if (-not $ok) { Log '    服务未就绪，请查看 logs\server.log' }
  } else {
    Log '    没有找到计划任务，请手动重启系统（双击 启动系统.bat）'
  }
} catch {
  Log ('    重启服务失败: ' + $_.Exception.Message)
}

Write-Host ''
Write-Host '完成。可以关闭此窗口，并把本窗口内容或 scripts\setup-sqlserver.log 的情况告诉助手。'
Start-Sleep -Seconds 3
