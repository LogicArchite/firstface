# 实验：关闭 TCP，仅用命名管道/共享内存启动 SQLEXPRESS
# 若启动成功则保持该配置（SSMS 本地连接默认走命名管道），失败则还原 TCP
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host; exit 1 }

$log = Join-Path $PSScriptRoot 'test-np-only.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 仅命名管道启动实验 ===' -Encoding UTF8

$base = 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQLServer\SuperSocketNetLib'
$tcp = "$base\Tcp"
$np = "$base\Np"
$sm = "$base\Sm"

function Show-Config {
  foreach ($n in @('Tcp', 'Np', 'Sm')) {
    $v = (Get-ItemProperty "$base\$n" -ErrorAction SilentlyContinue).Enabled
    Say ("    $n Enabled = $v")
  }
}

Say '--- 修改前 ---'; Show-Config

Say '--- 设置：Tcp=0, Np=1, Sm=1 ---'
try {
  Set-ItemProperty -Path $tcp -Name Enabled -Value 0 -Type DWord -ErrorAction Stop
  Set-ItemProperty -Path $np -Name Enabled -Value 1 -Type DWord -ErrorAction Stop
  Set-ItemProperty -Path $sm -Name Enabled -Value 1 -Type DWord -ErrorAction Stop
  Say '    已设置'
} catch { Say ('    设置失败: ' + $_.Exception.Message) }
Show-Config

Say '--- 启动服务 ---'
& cmd /c "net start MSSQL`$SQLEXPRESS 2>&1" | ForEach-Object { Say ('    ' + $_) }
Start-Sleep -Seconds 6
$svc = Get-Service 'MSSQL$SQLEXPRESS' -ErrorAction SilentlyContinue
$svc.Refresh()
Say ('服务状态: ' + $svc.Status)

if ($svc.Status -eq 'Running') {
  Say ''
  Say '✅ 成功！SQL Server 已在运行（命名管道 + 共享内存）'
  Say '   SSMS 里连接名填：localhost\SQLEXPRESS'
  Say '   （保持 TCP 关闭，避免触发那个网络库初始化错误）'
} else {
  Say ''
  Say '❌ 仍然失败，说明与 TCP 无关。以下是 ERRORLOG 末尾 ---'
  $err = 'C:\Program Files\Microsoft SQL Server\MSSQL17.SQLEXPRESS\MSSQL\Log\ERRORLOG'
  if (Test-Path -LiteralPath $err) { Get-Content -LiteralPath $err -Tail 12 | ForEach-Object { Say ('    ' + $_) } }
  Say '--- 还原 TCP=1 ---'
  try { Set-ItemProperty -Path $tcp -Name Enabled -Value 1 -Type DWord -ErrorAction Stop; Say '    已还原' } catch { Say ('    还原失败: ' + $_.Exception.Message) }
}

Write-Host ''
Write-Host ('完成，见 ' + $log) -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
