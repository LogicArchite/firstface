# 实验：还原 TCP 注册表改动（我之前的脚本写入了 IP1/IP2 和静态端口），再启动实例
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host; exit 1 }

$log = Join-Path $PSScriptRoot 'test-restore-tcp.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 还原 TCP 配置并启动 ===' -Encoding UTF8

$tcp = 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQLServer\SuperSocketNetLib\Tcp'
Say '--- 修改前 ---'
Say ('    Tcp Enabled = ' + (Get-ItemProperty $tcp -ErrorAction SilentlyContinue).Enabled)
Get-ChildItem $tcp -ErrorAction SilentlyContinue | ForEach-Object {
  $v = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
  Say ('    ' + $_.PSChildName + '  Enabled=' + $v.Enabled + ' TcpPort=' + $v.TcpPort + ' Dyn=[' + $v.TcpDynamicPorts + ']')
}

Say '--- 还原：关闭 TCP，清空我写入的端口值 ---'
try {
  Set-ItemProperty -Path $tcp -Name Enabled -Value 0 -Type DWord -ErrorAction Stop
  foreach ($ip in @('IPAll', 'IP1', 'IP2')) {
    $k = "$tcp\$ip"
    if (Test-Path $k) {
      Set-ItemProperty -Path $k -Name Enabled -Value 0 -Type DWord -ErrorAction SilentlyContinue
      Set-ItemProperty -Path $k -Name TcpPort -Value '' -Type String -ErrorAction SilentlyContinue
      Set-ItemProperty -Path $k -Name TcpDynamicPorts -Value '' -Type String -ErrorAction SilentlyContinue
      Say ('    已清理 ' + $ip)
    }
  }
} catch { Say ('    失败: ' + $_.Exception.Message) }

Say '--- 启动服务 ---'
& cmd /c "net start MSSQL`$SQLEXPRESS 2>&1" | ForEach-Object { Say ('    ' + $_) }
Start-Sleep -Seconds 6
$svc = Get-Service 'MSSQL$SQLEXPRESS' -ErrorAction SilentlyContinue
$svc.Refresh()
Say ('服务状态: ' + $svc.Status)

if ($svc.Status -eq 'Running') {
  Say ''
  Say '✅ 成功！实例已运行（TCP 关闭，走命名管道/共享内存）'
  Say '   SSMS 连接名：localhost\SQLEXPRESS'
  Say '   身份验证：Windows 身份验证'
} else {
  Say ''
  Say '❌ 仍然失败，ERRORLOG 末尾：'
  $err = 'C:\Program Files\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQL\Log\ERRORLOG'
  if (Test-Path -LiteralPath $err) { Get-Content -LiteralPath $err -Tail 10 | ForEach-Object { Say ('    ' + $_) } }
}

Write-Host ''
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
