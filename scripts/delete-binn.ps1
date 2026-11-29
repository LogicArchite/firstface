# 停止旧实例并删除 D:\shujuku5\MSSQL15.MSSQLSERVER\MSSQL\Binn
# 同时把 MSSQLSERVER 服务设为禁用（避免开机反复失败报错）
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host; exit 1 }

$log = Join-Path $PSScriptRoot 'delete-binn.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 停止旧实例并删除 Binn ===' -Encoding UTF8

$bin = 'D:\shujuku5\MSSQL15.MSSQLSERVER\MSSQL\Binn'
Say ('目标目录: ' + $bin)
if (-not (Test-Path -LiteralPath $bin)) { Say '目录已不存在，无需删除'; if (-not $NoPause) { Read-Host }; exit 0 }

# 1) 停止相关服务
Say '1) 停止旧实例相关服务'
foreach ($svcName in @('MSSQLSERVER', 'SQLSERVERAGENT')) {
  $s = Get-Service $svcName -ErrorAction SilentlyContinue
  if ($s) {
    Say ('    ' + $svcName + ' 当前: ' + $s.Status)
    if ($s.Status -ne 'Stopped') {
      try { Stop-Service $svcName -Force -ErrorAction Stop; Say ('    已停止 ' + $svcName) }
      catch { Say ('    停止失败: ' + $_.Exception.Message) }
    }
  }
}

# 2) 结束任何从该目录运行的进程
Say '2) 检查并结束占用进程'
$procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -like 'D:\shujuku5\MSSQL15*' }
if ($procs) {
  foreach ($p in $procs) {
    Say ('    结束 ' + $p.Name + ' (PID ' + $p.ProcessId + ')')
    try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch { Say ('    失败: ' + $_.Exception.Message) }
  }
} else { Say '    没有进程从该目录运行' }
Start-Sleep -Seconds 2

# 3) 接管权限
Say '3) 接管目录权限（takeown + icacls）'
& cmd /c "takeown /f `"$bin`" /r /d y >nul 2>&1"
& cmd /c "icacls `"$bin`" /grant *S-1-5-32-544:(OI)(CI)F /t /c >nul 2>&1"
& cmd /c "icacls `"$bin`" /grant *S-1-5-18:(OI)(CI)F /t /c >nul 2>&1"
Say '    权限已授予 Administrators / SYSTEM'

# 4) 删除
Say '4) 删除目录'
$before = (Get-ChildItem -LiteralPath $bin -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum)
Say ('    删除前: ' + $before.Count + ' 个文件 / ' + [math]::Round($before.Sum/1MB,1) + ' MB')
try {
  Remove-Item -LiteralPath $bin -Recurse -Force -ErrorAction Stop
  Say '    ✅ 删除成功'
} catch {
  Say ('    第一次删除失败: ' + $_.Exception.Message)
  Say '    改用 cmd rd 再试一次'
  & cmd /c "rd /s /q `"$bin`" 2>&1" | ForEach-Object { Say ('        ' + $_) }
}

Start-Sleep -Seconds 2
$exists = Test-Path -LiteralPath $bin
Say ('5) 删除后目录是否仍存在: ' + $exists)
if ($exists) {
  $left = Get-ChildItem -LiteralPath $bin -Recurse -Force -ErrorAction SilentlyContinue
  Say ('    剩余条目: ' + ($left | Measure-Object).Count)
  $left | Select-Object -First 15 | ForEach-Object { Say ('    ' + $_.FullName) }
} else {
  Say '    目录已彻底删除'
}

# 6) 禁用服务，避免开机报错
Say '6) 把 MSSQLSERVER 服务设为禁用（防止开机反复失败）'
$s2 = Get-Service MSSQLSERVER -ErrorAction SilentlyContinue
if ($s2) {
  try { Set-Service MSSQLSERVER -StartupType Disabled -ErrorAction Stop; Say '    已设为 Disabled' }
  catch { Say ('    设置失败: ' + $_.Exception.Message) }
  try {
    $s2.Refresh()
    Say ('    当前状态: ' + $s2.Status + ' / 启动类型: ' + $s2.StartType)
  } catch { }
} else { Say '    服务不存在' }

Say ''
Say '完成。'
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
