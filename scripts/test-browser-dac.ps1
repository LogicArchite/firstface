# 实验：启用并启动 SQL Browser，再启动 SQLEXPRESS，观察 DAC 监听是否成功
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host; exit 1 }

$log = Join-Path $PSScriptRoot 'test-browser-dac.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== SQL Browser / DAC 实验 ===' -Encoding UTF8

# 1) SQL Browser
$b = Get-Service SQLBrowser -ErrorAction SilentlyContinue
Say ('SQLBrowser 当前: ' + $(if ($b) { $b.Status } else { '不存在' }))
try {
  Set-Service SQLBrowser -StartupType Automatic -ErrorAction Stop
  if ($b.Status -ne 'Running') { Start-Service SQLBrowser -ErrorAction Stop }
  Start-Sleep -Seconds 2
  $b.Refresh()
  Say ('SQLBrowser 之后: ' + $b.Status)
} catch { Say ('启动 SQLBrowser 失败: ' + $_.Exception.Message) }

# 2) 检查 AdminConnection 注册表
$ac = 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQLServer\SuperSocketNetLib\AdminConnection'
Say ('--- AdminConnection 键 ---')
Get-ChildItem $ac -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
  $v = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
  Say ('    ' + $_.PSChildName + ' Enabled=' + $v.Enabled + ' TcpPort=' + $v.TcpPort + ' TcpDynamicPorts=[' + $v.TcpDynamicPorts + ']')
}

# 3) 启动 SQLEXPRESS
Say '--- 启动 SQLEXPRESS ---'
& cmd /c "net start MSSQL`$SQLEXPRESS 2>&1" | ForEach-Object { Say ('    ' + $_) }
Start-Sleep -Seconds 5
$svc = Get-Service 'MSSQL$SQLEXPRESS' -ErrorAction SilentlyContinue
Say ('服务状态: ' + $(if ($svc) { $svc.Status } else { '?' }))

$port = Test-NetConnection -ComputerName 127.0.0.1 -Port 14330 -InformationLevel Quiet -WarningAction SilentlyContinue
Say ('14330 监听: ' + $port)

# 4) ERRORLOG 末尾
$err = 'C:\Program Files\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQL\Log\ERRORLOG'
if (Test-Path -LiteralPath $err) {
  Say '--- ERRORLOG 末尾 15 行 ---'
  Get-Content -LiteralPath $err -Tail 15 -ErrorAction SilentlyContinue | ForEach-Object { Say ('    ' + $_) }
}

Write-Host ''
Write-Host ('完成，见 ' + $log) -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
