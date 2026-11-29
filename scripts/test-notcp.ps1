# 实验：关闭 TCP，仅用共享内存/命名管道启动 SQLEXPRESS，判断故障是否在 TCP 路径
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host; exit 1 }

$log = Join-Path $PSScriptRoot 'test-notcp.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 关闭 TCP 实验 ===' -Encoding UTF8

$tcp = 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQLServer\SuperSocketNetLib\Tcp'
$np = 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQLServer\SuperSocketNetLib\Np'
$sm = 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQLServer\SuperSocketNetLib\Sm'

Say '--- Winsock 目录中的异常提供程序 ---'
& cmd /c "netsh winsock show catalog 2>&1" | Select-String -Pattern "描述|Description|路径|Path|提供程序|Provider" | Select-Object -First 30 | ForEach-Object { Say ('    ' + $_.Line.Trim()) }

Say '--- 关闭 TCP，开启 NP + SM ---'
try {
  Set-ItemProperty -Path $tcp -Name Enabled -Value 0 -Type DWord -ErrorAction Stop
  Set-ItemProperty -Path $np -Name Enabled -Value 1 -Type DWord -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $sm -Name Enabled -Value 1 -Type DWord -ErrorAction SilentlyContinue
  Say '    已修改'
} catch { Say ('    失败: ' + $_.Exception.Message) }

Say '--- 启动 SQLEXPRESS ---'
& cmd /c "net start MSSQL`$SQLEXPRESS 2>&1" | ForEach-Object { Say ('    ' + $_) }
Start-Sleep -Seconds 5
$svc = Get-Service 'MSSQL$SQLEXPRESS' -ErrorAction SilentlyContinue
Say ('服务状态: ' + $(if ($svc) { $svc.Status } else { '?' }))

$err = 'C:\Program Files\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQL\Log\ERRORLOG'
if (Test-Path -LiteralPath $err) {
  Say '--- ERRORLOG 末尾 12 行 ---'
  Get-Content -LiteralPath $err -Tail 12 -ErrorAction SilentlyContinue | ForEach-Object { Say ('    ' + $_) }
}

Say '--- 还原 TCP 开启 ---'
try { Set-ItemProperty -Path $tcp -Name Enabled -Value 1 -Type DWord -ErrorAction Stop; Say '    已还原' } catch { Say ('    还原失败: ' + $_.Exception.Message) }

Write-Host ''
Write-Host ('完成，见 ' + $log) -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
