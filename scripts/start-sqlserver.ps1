# 启动 SQL Server 并诊断（需要管理员权限）
# 设计目标：即使启动失败，也要把"为什么失败"打印并写入日志，便于定位
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host '需要管理员权限：请双击 start-sqlserver.bat 并在 UAC 里点"是"。' -ForegroundColor Yellow
  Read-Host '按回车退出'
  exit 1
}

$serviceName = 'MSSQLSERVER'
$log = Join-Path $PSScriptRoot 'start-sqlserver.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 启动 / 诊断 SQL Server ===' -Encoding UTF8

function Test-Exists($p) {
  try { return (Test-Path -LiteralPath $p) } catch { return $false }
}

$svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if (-not $svc) { Say "找不到服务 $serviceName"; Read-Host '按回车退出'; exit 1 }
Say ("当前服务状态: " + $svc.Status)

# 1) 读取实例路径与启动参数（-d 数据 / -e 错误日志 / -l 日志）
$imagePath = $null
try { $imagePath = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Services\MSSQLSERVER' -ErrorAction Stop).ImagePath } catch { }
Say ("服务程序: " + $imagePath)
$root = $null
if ($imagePath -match '^"([^"]+)"') {
  $root = Split-Path -Parent (Split-Path -Parent $matches[1])
  Say ("实例根目录: " + $root)
}

$dataFile = $null
$logFile = $null
$errFile = $null
try {
  $params = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL15.MSSQLSERVER\MSSQLServer\Parameters' -ErrorAction Stop
  $params.PSObject.Properties | Where-Object { $_.Name -like 'SQLArg*' } | Sort-Object Name | ForEach-Object {
    Say ('  参数 ' + $_.Name + ' = ' + $_.Value)
    $v = [string]$_.Value
    if ($v -like '-d*') { $dataFile = $v.Substring(2) }
    if ($v -like '-l*') { $logFile = $v.Substring(2) }
    if ($v -like '-e*') { $errFile = $v.Substring(2) }
  }
} catch { Say ('  读取启动参数失败: ' + $_.Exception.Message) }

foreach ($pair in @(@('主数据文件', $dataFile), @('事务日志', $logFile), @('错误日志', $errFile))) {
  if ($pair[1]) { Say ('  ' + $pair[0] + ': ' + $pair[1] + '  -> 存在=' + (Test-Exists $pair[1])) }
}

# 2) 尝试启动
if ($svc.Status -ne 'Running') {
  Say '正在启动服务 ...'
  try { Start-Service -Name $serviceName -ErrorAction Stop } catch { Say ('Start-Service 报错: ' + $_.Exception.Message) }

  # 再给 12 秒，看它是否其实起来了
  $deadline = (Get-Date).AddSeconds(12)
  do { Start-Sleep -Seconds 2; try { $svc.Refresh() } catch { } } while ($svc.Status -ne 'Running' -and (Get-Date) -lt $deadline)
  Say ('启动后状态: ' + $svc.Status)

  if ($svc.Status -ne 'Running') {
    Say '--- 直接调用 sc.exe start 获取系统错误码 ---'
    try { & sc.exe start MSSQLSERVER 2>&1 | ForEach-Object { Say ('    ' + $_) } } catch { }
    Start-Sleep -Seconds 2
    try { $svc.Refresh() } catch { }
    Say ('sc start 之后状态: ' + $svc.Status)
  }
}

$running = ($svc.Status -eq 'Running')

# 3) 端口
$port = $false
if ($running) {
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 700
    if (Test-NetConnection -ComputerName 127.0.0.1 -Port 1433 -InformationLevel Quiet -WarningAction SilentlyContinue) { $port = $true; break }
  }
  Say ('1433 监听: ' + $port)
}

# 4) 无论成功失败，都打印 SQL Server 自己的 ERRORLOG
$candidates = @()
if ($errFile) { $candidates += $errFile }
if ($root) { $candidates += "$root\MSSQL\Log\ERRORLOG"; $candidates += "$root\MSSQL\Log\ERRORLOG.1"; $candidates += "$root\MSSQL\DATA\ERRORLOG" }
Say '--- 尝试读取 SQL Server ERRORLOG ---'
$found = $false
foreach ($f in $candidates) {
  if (-not (Test-Exists $f)) { Say ('  (不存在) ' + $f); continue }
  Say ('  --- ' + $f + ' 末尾 30 行 ---')
  try {
    Get-Content -LiteralPath $f -Tail 30 -ErrorAction Stop | ForEach-Object { Say ('    ' + $_) }
    $found = $true
    break
  } catch { Say ('  读取失败: ' + $_.Exception.Message) }
}
if (-not $found) { Say '  没能读到 ERRORLOG（可能权限或路径问题）' }

# 4.1) 数据目录清单与权限（判断 master.mdf 是否存在、服务账号有无权限）
$dataDir = $null
if ($dataFile) { $dataDir = Split-Path -Parent $dataFile }
if (-not $dataDir -and $root) { $dataDir = "$root\MSSQL\DATA" }
if ($dataDir) {
  Say ('--- 数据目录: ' + $dataDir + ' ---')
  Say ('  目录存在: ' + (Test-Exists $dataDir))
  Say '  --- 目录内容（含系统文件）---'
  try { & cmd /c "dir /a `"$dataDir`" 2>&1" | ForEach-Object { Say ('    ' + $_) } } catch { Say ('    dir 失败: ' + $_.Exception.Message) }
  Say '  --- 目录权限 ---'
  try { & icacls "$dataDir" 2>&1 | ForEach-Object { Say ('    ' + $_) } } catch { Say ('    icacls 失败: ' + $_.Exception.Message) }
}

# 4.2) 完整复制一份 ERRORLOG 到工作区，便于离线查看
if ($errFile -and (Test-Exists $errFile)) {
  $copyDir = Join-Path $PSScriptRoot 'diagnostics'
  try {
    New-Item -ItemType Directory -Path $copyDir -Force | Out-Null
    Copy-Item -LiteralPath $errFile -Destination (Join-Path $copyDir 'ERRORLOG.txt') -Force -ErrorAction Stop
    Say ('  已复制 ERRORLOG 到: ' + (Join-Path $copyDir 'ERRORLOG.txt'))
  } catch { Say ('  复制 ERRORLOG 失败: ' + $_.Exception.Message) }
}

# 5) 系统事件
Say '--- 最近的 SQL Server 相关系统事件 ---'
try {
  Get-WinEvent -FilterHashtable @{ LogName = 'System'; StartTime = (Get-Date).AddHours(-8) } -ErrorAction Stop |
    Where-Object { $_.Message -like '*MSSQL*' } | Select-Object -First 10 |
    ForEach-Object { Say ('    ' + $_.TimeCreated.ToString('MM-dd HH:mm:ss') + ' [' + $_.ProviderName + '/' + $_.Id + '] ' + ($_.Message -replace "`r?`n", ' ')) }
} catch { Say ('    读取事件失败: ' + $_.Exception.Message) }

# 6) 服务已起来才做验证与应用重启
if ($running -and $port) {
  Say '--- 用 hw_app 账号验证连接 ---'
  $envFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'
  $dbName = 'renzihao'; $dbUser = 'hw_app'; $dbPass = 'HwApp#ChangeMe'
  if (Test-Path -LiteralPath $envFile) {
    foreach ($line in Get-Content -LiteralPath $envFile) {
      if ($line -match '^\s*DB_NAME\s*=\s*(.+)$') { $dbName = $matches[1].Trim() }
      if ($line -match '^\s*DB_USER\s*=\s*(.+)$') { $dbUser = $matches[1].Trim() }
      if ($line -match '^\s*DB_PASSWORD\s*=\s*(.+)$') { $dbPass = $matches[1].Trim() }
    }
  }
  try {
    $cs = "Server=127.0.0.1,1433;User Id=$dbUser;Password=$dbPass;Database=$dbName;TrustServerCertificate=True;Connect Timeout=20"
    $conn = New-Object System.Data.SqlClient.SqlConnection $cs
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = 'SELECT COUNT(*) FROM sys.tables'
    $tables = $cmd.ExecuteScalar()
    $cmd.CommandText = 'SELECT COUNT(*) FROM dbo.users'
    $users = $cmd.ExecuteScalar()
    $conn.Close()
    Say ("SQL 账号连接成功：$dbName 中 $tables 张表，users 有 $users 行")
  } catch { Say ('SQL 账号连接失败: ' + $_.Exception.Message) }

  Say '--- 重启应用服务 ---'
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
if ($running) { Write-Host 'SQL Server 已在运行。' -ForegroundColor Green }
else { Write-Host 'SQL Server 仍未启动。诊断信息已写入 scripts\start-sqlserver.log' -ForegroundColor Yellow }
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
