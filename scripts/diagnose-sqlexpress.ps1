# 诊断 SQLEXPRESS（SQL Server 2025）启动失败 + 验证系统 TLS 是否恢复
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host '按回车退出'; exit 1 }

$log = Join-Path $PSScriptRoot 'diagnose-sqlexpress.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 诊断 SQLEXPRESS ===' -Encoding UTF8

Say '--- 1. 系统 TLS（Schannel）是否恢复 ---'
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $r = Invoke-WebRequest -Uri 'https://www.baidu.com' -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop
  Say ('    HTTPS 请求成功: HTTP ' + $r.StatusCode + '  → Schannel 正常')
} catch {
  Say ('    HTTPS 失败: ' + $_.Exception.Message + '  → Schannel 仍异常')
}

Say '--- 2. SQLEXPRESS 服务状态 ---'
$svc = Get-Service 'MSSQL$SQLEXPRESS' -ErrorAction SilentlyContinue
Say ('    ' + $(if ($svc) { $svc.Status } else { '不存在' }))

Say '--- 3. ERRORLOG ---'
$candidates = @(
  'C:\Program Files\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQL\Log\ERRORLOG',
  'C:\Program Files\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQL\Log\ERRORLOG.1'
)
foreach ($f in $candidates) {
  if (Test-Path -LiteralPath $f) {
    Say ('    --- ' + $f + ' 末尾 40 行 ---')
    Get-Content -LiteralPath $f -Tail 40 -ErrorAction SilentlyContinue | ForEach-Object { Say ('        ' + $_) }
    break
  } else { Say ('    (不存在) ' + $f) }
}

Say '--- 4. 最近事件 ---'
try {
  Get-WinEvent -FilterHashtable @{ LogName='System'; StartTime=(Get-Date).AddHours(-1) } -MaxEvents 60 -ErrorAction Stop |
    Where-Object { $_.Message -like '*SQL*' -or $_.Message -like '*MSSQL*' } |
    Select-Object -First 12 |
    ForEach-Object { Say ('    ' + $_.TimeCreated.ToString('HH:mm:ss') + ' [' + $_.ProviderName + '/' + $_.Id + '] ' + (($_.Message -replace "`r?`n", ' '))) }
} catch { Say ('    读取事件失败: ' + $_.Exception.Message) }

Say '--- 5. 尝试启动 ---'
& cmd /c "net start MSSQL`$SQLEXPRESS 2>&1" | ForEach-Object { Say ('    ' + $_) }
Start-Sleep -Seconds 3
$svc2 = Get-Service 'MSSQL$SQLEXPRESS' -ErrorAction SilentlyContinue
Say ('    之后状态: ' + $(if ($svc2) { $svc2.Status } else { '?' }))

Write-Host ''
Write-Host ('完成，见 ' + $log) -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
