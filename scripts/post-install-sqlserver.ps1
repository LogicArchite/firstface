# 全新安装 SQL Server 之后的一键配置（需要管理员权限）
# 作用：开 TCP + 混合验证 → 重启实例 → 建库 renzihao → 建登录 hw_app → 建 18 张表
#      → 写入 .env → 重启应用服务 → 验证 driver=mssql
#
# 用法示例：
#   PowerShell -File post-install-sqlserver.ps1                        # 默认实例 MSSQLSERVER，端口 1433
#   PowerShell -File post-install-sqlserver.ps1 -Instance SQLEXPRESS   # 命名实例，自动用端口 14330
#   PowerShell -File post-install-sqlserver.ps1 -Instance SQLEXPRESS -Port 1433
#   ... -DryRun                                                        # 只打印计划，不做修改

param(
  [string]$Instance = 'MSSQLSERVER',
  [int]$Port = 0,
  [string]$Database = 'renzihao',
  [string]$LoginUser = 'hw_app',
  [string]$LoginPass = 'HwApp#ChangeMe',
  [switch]$DryRun
)

$ErrorActionPreference = 'Continue'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin -and -not $DryRun) {
  Write-Host '需要管理员权限：请右键「安装后一键配置.bat」→ 以管理员身份运行。' -ForegroundColor Yellow
  Read-Host '按回车退出'
  exit 1
}

if ($Instance -eq 'MSSQLSERVER') { if ($Port -eq 0) { $Port = 1433 } } elseif ($Port -eq 0) { $Port = 14330 }

$log = Join-Path $PSScriptRoot 'post-install-sqlserver.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value "=== 安装后配置 instance=$Instance port=$Port db=$Database dryRun=$DryRun ===" -Encoding UTF8

$serviceName = if ($Instance -eq 'MSSQLSERVER') { 'MSSQLSERVER' } else { "MSSQL`$$Instance" }
$serverBracket = if ($Instance -eq 'MSSQLSERVER') { '.' } else { ".\$Instance" }
Say ("目标实例: $Instance   服务名: $serviceName   端口: $Port")

# 1) 找到实例对应的注册表键（例如 MSSQL15.SQLEXPRESS）
$instanceKey = $null
try {
  $names = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\Instance Names\SQL' -ErrorAction Stop
  foreach ($prop in $names.PSObject.Properties) {
    if ($prop.Name -eq $Instance) { $instanceKey = $prop.Value; break }
  }
} catch { }
if (-not $instanceKey) {
  Say "找不到实例 [$Instance] 的注册表信息。请确认实例名（默认实例是 MSSQLSERVER）。"
  Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\Instance Names\SQL' -ErrorAction SilentlyContinue |
    ForEach-Object { $_.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' } | ForEach-Object { Say ("  已安装实例: " + $_.Name + ' -> ' + $_.Value) } }
  if (-not $DryRun) { Read-Host '按回车退出' }
  exit 1
}
Say ("实例注册名: $instanceKey")

$svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
Say ('服务当前状态: ' + $(if ($svc) { $svc.Status } else { '不存在' }))

$base = "HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\$instanceKey\MSSQLServer"
$tcp = "$base\SuperSocketNetLib\Tcp"

Say '1/7 开启 TCP/IP 与静态端口'
Say ("    $tcp -> Enabled=1, TcpPort=$Port, TcpDynamicPorts=''")
if (-not $DryRun) {
  try {
    Set-ItemProperty -Path $tcp -Name Enabled -Value 1 -Type DWord
    foreach ($ip in @('IPAll', 'IP1', 'IP2')) {
      New-Item -Path "$tcp\$ip" -Force | Out-Null
      Set-ItemProperty -Path "$tcp\$ip" -Name Enabled -Value 1 -Type DWord
      Set-ItemProperty -Path "$tcp\$ip" -Name TcpPort -Value "$Port" -Type String
      Set-ItemProperty -Path "$tcp\$ip" -Name TcpDynamicPorts -Value '' -Type String
    }
    Say '    已写入'
  } catch { Say ('    写入失败: ' + $_.Exception.Message) }
}

Say '2/7 开启混合身份验证（LoginMode=2）'
Say ("    $base -> LoginMode=2")
if (-not $DryRun) {
  try { Set-ItemProperty -Path $base -Name LoginMode -Value 2 -Type DWord; Say '    已写入' } catch { Say ('    写入失败: ' + $_.Exception.Message) }
}

Say '3/7 重启实例服务'
if (-not $DryRun) {
  try {
    if ($svc.Status -ne 'Stopped') { Stop-Service -Name $serviceName -Force -ErrorAction Stop; $svc.WaitForStatus('Stopped', '00:01:30') }
    Start-Service -Name $serviceName -ErrorAction Stop
    $deadline = (Get-Date).AddSeconds(150)
    do { Start-Sleep -Seconds 2; $svc.Refresh() } while ($svc.Status -ne 'Running' -and (Get-Date) -lt $deadline)
    $svc.Refresh()
    Say ('    服务状态: ' + $svc.Status)
  } catch { Say ('    启动失败: ' + $_.Exception.Message) }
}

$running = $svc -and $svc.Status -eq 'Running'
if (-not $running) {
  Say '服务未运行，后续步骤中止。请先把实例启动起来（可用 Windows 服务管理器）。'
  if (-not $DryRun) { Read-Host '按回车退出' }
  exit 1
}

Say '4/7 等待 TCP 端口就绪'
$portOk = $false
if (-not $DryRun) {
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 800
    if (Test-NetConnection -ComputerName 127.0.0.1 -Port $Port -InformationLevel Quiet -WarningAction SilentlyContinue) { $portOk = $true; break }
  }
  Say ('    127.0.0.1:' + $Port + ' 监听: ' + $portOk)
} else { Say '    (dry run 跳过)' }

Say '5/7 建库、建登录、建用户'
if (-not $DryRun) {
  try {
    $csSys = "Server=$serverBracket;Integrated Security=SSPI;Database=master;TrustServerCertificate=True;Connect Timeout=20"
    $conn = New-Object System.Data.SqlClient.SqlConnection $csSys
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandTimeout = 60
    $cmd.CommandText = "IF DB_ID(N'$Database') IS NULL CREATE DATABASE [$Database]"
    $cmd.ExecuteNonQuery() | Out-Null
    Say "    数据库 [$Database] 就绪"
    $cmd.CommandText = "IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'$LoginUser') CREATE LOGIN [$LoginUser] WITH PASSWORD = N'$LoginPass', CHECK_POLICY = OFF, CHECK_EXPIRATION = OFF"
    $cmd.ExecuteNonQuery() | Out-Null
    Say "    登录 [$LoginUser] 就绪"
    $cmd.CommandText = "USE [$Database]; IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'$LoginUser') CREATE USER [$LoginUser] FOR LOGIN [$LoginUser]; IF IS_ROLEMEMBER('db_owner','$LoginUser') = 0 ALTER ROLE db_owner ADD MEMBER [$LoginUser];"
    $cmd.ExecuteNonQuery() | Out-Null
    $conn.Close()
    Say "    [$LoginUser] 已获得 $Database 的 db_owner"
  } catch { Say ('    失败: ' + $_.Exception.Message) }
} else { Say '    (dry run 跳过)' }

Say '6/7 建立 18 张表'
if (-not $DryRun) {
  $apply = Join-Path $PSScriptRoot 'apply-schema.ps1'
  & powershell -NoProfile -ExecutionPolicy Bypass -File $apply -Database $Database -LoginUser $LoginUser -LoginPass $LoginPass -Server $serverBracket
} else { Say '    (dry run 跳过)' }

Say '7/7 写入 .env 并重启应用服务'
$envFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'
Say ("    .env: DB_CLIENT=auto  DB_PORT=$Port  DB_NAME=$Database  DB_USER=$LoginUser")
if (-not $DryRun) {
  try {
    $lines = Get-Content -LiteralPath $envFile -ErrorAction Stop
    $out = @()
    $seen = @{}
    foreach ($line in $lines) {
      if ($line -match '^\s*DB_CLIENT\s*=') { $out += 'DB_CLIENT=auto'; $seen.client = $true; continue }
      if ($line -match '^\s*DB_PORT\s*=') { $out += "DB_PORT=$Port"; $seen.port = $true; continue }
      if ($line -match '^\s*DB_NAME\s*=') { $out += "DB_NAME=$Database"; $seen.name = $true; continue }
      if ($line -match '^\s*DB_USER\s*=') { $out += "DB_USER=$LoginUser"; $seen.user = $true; continue }
      if ($line -match '^\s*DB_PASSWORD\s*=') { $out += "DB_PASSWORD=$LoginPass"; $seen.pass = $true; continue }
      $out += $line
    }
    if (-not $seen.client) { $out += 'DB_CLIENT=auto' }
    if (-not $seen.port) { $out += "DB_PORT=$Port" }
    if (-not $seen.name) { $out += "DB_NAME=$Database" }
    if (-not $seen.user) { $out += "DB_USER=$LoginUser" }
    if (-not $seen.pass) { $out += "DB_PASSWORD=$LoginPass" }
    Set-Content -LiteralPath $envFile -Value $out -Encoding UTF8
    Say '    .env 已更新'
  } catch { Say ('    更新 .env 失败: ' + $_.Exception.Message) }

  try {
    Stop-ScheduledTask -TaskName 'HomeworkSubmitSystem' -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    Start-ScheduledTask -TaskName 'HomeworkSubmitSystem'
    for ($i = 0; $i -lt 15; $i++) {
      Start-Sleep -Seconds 2
      try {
        $res = Invoke-WebRequest -Uri 'http://127.0.0.1:4000/api/health' -UseBasicParsing -TimeoutSec 5
        if ($res.StatusCode -eq 200) {
          $db = ($res.Content | ConvertFrom-Json).db
          Say ('    health 200 -> driver=' + $db.driver + '  target=' + $db.target)
          break
        }
      } catch { }
    }
  } catch { Say ('    重启应用失败: ' + $_.Exception.Message) }
}

Write-Host ''
Write-Host '全部完成。' -ForegroundColor Green
Write-Host '如需把现有 SQLite 数据导入该库（会清空库里的演示数据）：' -ForegroundColor Gray
Write-Host '  schtasks /end /tn HomeworkSubmitSystem' -ForegroundColor Gray
Write-Host '  node scripts\migrate-sqlite-to-mssql.mjs --force' -ForegroundColor Gray
Write-Host '  schtasks /run /tn HomeworkSubmitSystem' -ForegroundColor Gray
if (-not $DryRun) { Read-Host '按回车关闭窗口' }
