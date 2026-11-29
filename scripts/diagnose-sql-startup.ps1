# 深入诊断 SQL Server 启动失败（需要管理员权限，只读为主）
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host '需要管理员权限' -ForegroundColor Yellow
  Read-Host '按回车退出'
  exit 1
}

$log = Join-Path $PSScriptRoot 'diagnose-sql.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== SQL Server 启动失败深入诊断 ===' -Encoding UTF8

$svc = Get-Service MSSQLSERVER -ErrorAction SilentlyContinue
$svcReg = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Services\MSSQLSERVER' -ErrorAction SilentlyContinue
Say ('服务状态: ' + $(if ($svc) { $svc.Status } else { '不存在' }))
Say ('运行账户: ' + $svcReg.ObjectName)

# 1. 最新 ERRORLOG
$errlog = 'D:\shujuku5\MSSQL15.MSSQLSERVER\MSSQL\Log\ERRORLOG'
Say '--- ERRORLOG 最后 40 行 ---'
if (Test-Path -LiteralPath $errlog) {
  Get-Content -LiteralPath $errlog -Tail 40 -ErrorAction SilentlyContinue | ForEach-Object { Say ('    ' + $_) }
} else { Say '    找不到 ERRORLOG' }

# 2. 系统证书/密钥存储目录
Say '--- 证书与密钥目录（管理员视角）---'
$paths = @(
  'C:\Windows\System32\config\systemprofile\AppData\Roaming\Microsoft\SystemCertificates',
  'C:\Windows\System32\config\systemprofile\AppData\Roaming\Microsoft\SystemCertificates\My',
  'C:\Windows\System32\config\systemprofile\AppData\Roaming\Microsoft\SystemCertificates\CA',
  'C:\Windows\System32\config\systemprofile\AppData\Roaming\Microsoft\SystemCertificates\Root',
  'C:\Windows\System32\config\systemprofile\AppData\Roaming\Microsoft\Crypto\RSA\S-1-5-18',
  'C:\ProgramData\Microsoft\Crypto\RSA\MachineKeys'
)
foreach ($p in $paths) {
  $exists = Test-Path -LiteralPath $p
  $count = '-'
  if ($exists) { $count = (Get-ChildItem -LiteralPath $p -Force -ErrorAction SilentlyContinue | Measure-Object).Count }
  Say ("    " + $p + " -> exists=" + $exists + " 子项数=" + $count)
}

# 3. MachineKeys 权限
Say '--- MachineKeys 权限 ---'
& icacls 'C:\ProgramData\Microsoft\Crypto\RSA\MachineKeys' 2>&1 | ForEach-Object { Say ('    ' + $_) }

# 4. SCHANNEL 协议完整配置
Say '--- SCHANNEL Protocols 完整配置 ---'
$proto = 'HKLM:\SYSTEM\CurrentControlSet\Control\SecurityProviders\SCHANNEL\Protocols'
Get-ChildItem $proto -ErrorAction SilentlyContinue | ForEach-Object {
  $name = $_.PSChildName
  foreach ($side in @('Server', 'Client')) {
    $k = Join-Path $_.PSPath $side
    if (Test-Path $k) {
      $v = Get-ItemProperty $k -ErrorAction SilentlyContinue
      Say ("    " + $name + '/' + $side + ' Enabled=' + $v.Enabled + ' DisabledByDefault=' + $v.DisabledByDefault)
    }
  }
}

# 5. SCHANNEL Ciphers/Hashes/KeyExchange 是否有 Enabled=0
Say '--- 被显式禁用的加密组件 ---'
foreach ($sub in @('Ciphers', 'Hashes', 'KeyExchangeAlgorithms')) {
  $base = Join-Path $proto "..\$sub"
  Get-ChildItem "HKLM:\SYSTEM\CurrentControlSet\Control\SecurityProviders\SCHANNEL\$sub" -ErrorAction SilentlyContinue | ForEach-Object {
    $v = (Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).Enabled
    if ($v -eq 0) { Say ("    [$sub] " + $_.PSChildName + ' Enabled=0') }
  }
}

# 6. 本地机器证书存储里是否有证书
Say '--- LocalMachine\My 证书数量 ---'
try {
  $certs = Get-ChildItem Cert:\LocalMachine\My -ErrorAction Stop
  Say ('    ' + ($certs | Measure-Object).Count)
  $certs | Select-Object -First 5 | ForEach-Object { Say ('    ' + $_.Subject + ' | ' + $_.Thumbprint) }
} catch { Say ('    读取失败: ' + $_.Exception.Message) }

# 7. 尝试启动并记录输出
Say '--- net start MSSQLSERVER ---'
& cmd /c "net start MSSQLSERVER 2>&1" | ForEach-Object { Say ('    ' + $_) }
Start-Sleep -Seconds 3
$svcAfter = Get-Service MSSQLSERVER -ErrorAction SilentlyContinue
Say ('    之后服务状态: ' + $(if ($svcAfter) { $svcAfter.Status } else { '未知' }))

Write-Host ''
Write-Host '诊断完成，结果在 scripts\diagnose-sql.log' -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
