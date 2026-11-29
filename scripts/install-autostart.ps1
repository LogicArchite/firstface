# 注册「开机自启」计划任务（需要管理员权限）
# 用 PowerShell 的计划任务接口，路径含空格也能正确处理
$ErrorActionPreference = 'Stop'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host '需要管理员权限：请右键「注册开机自启.bat」→ 以管理员身份运行。' -ForegroundColor Yellow
  Read-Host '按回车退出'
  exit 1
}

$root = Split-Path -Parent $PSScriptRoot
$serverScript = Join-Path $root 'server\src\index.js'
if (-not (Test-Path -LiteralPath $serverScript)) {
  Write-Host "找不到入口文件：$serverScript" -ForegroundColor Red
  Read-Host '按回车退出'
  exit 1
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) {
  foreach ($candidate in @('C:\Program Files\nodejs\node.exe', 'C:\Users\admin\nodejs\node.exe')) {
    if (Test-Path -LiteralPath $candidate) { $node = $candidate; break }
  }
}
if (-not $node) {
  Write-Host '找不到 node.exe，请先安装 Node.js 18+' -ForegroundColor Red
  Read-Host '按回车退出'
  exit 1
}

$taskName = 'HomeworkSubmitSystem'
Write-Host "Node    : $node"
Write-Host "入口    : $serverScript"
Write-Host "工作目录: $root"
Write-Host ''

# 已有的旧任务先删掉，避免同名冲突
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue

# 如果 4000 端口被旧实例占着，先停掉，避免新进程端口冲突
$listener = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
  $proc = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
  if ($proc -and $proc.ProcessName -eq 'node') {
    Write-Host "停止占用 4000 端口的旧 node 进程 (PID $($proc.Id)) ..."
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
  } elseif ($proc) {
    Write-Host "警告：4000 端口被 $($proc.ProcessName) 占用，请先关闭它。" -ForegroundColor Yellow
  }
}

$action = New-ScheduledTaskAction -Execute $node -Argument ('"' + $serverScript + '"') -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host ''
Write-Host "计划任务「$taskName」已注册（触发：系统启动时 / 账户：SYSTEM / 最高权限）" -ForegroundColor Green

Write-Host '正在启动...'
Start-ScheduledTask -TaskName $taskName
Start-Sleep -Seconds 8

$ok = $false
for ($i = 0; $i -lt 10; $i++) {
  try {
    $res = Invoke-WebRequest -Uri 'http://127.0.0.1:4000/api/health' -UseBasicParsing -TimeoutSec 5
    if ($res.StatusCode -eq 200) { $ok = $true; break }
  } catch { Start-Sleep -Seconds 1 }
}

if ($ok) {
  Write-Host '健康检查：HTTP 200  OK' -ForegroundColor Green
  Write-Host ''
  Write-Host '以后关机重启会自动启动，不需要任何操作。' -ForegroundColor Green
} else {
  Write-Host '健康检查失败。请查看 logs\server.log，或手动跑一次看报错。' -ForegroundColor Yellow
  $info = Get-ScheduledTaskInfo -TaskName $taskName -ErrorAction SilentlyContinue
  if ($info) { Write-Host ("任务上次运行结果代码: " + $info.LastTaskResult) }
}
Write-Host ''
Write-Host "打开     http://localhost:4000"
Write-Host "停止     schtasks /end /tn `"$taskName`""
Write-Host "启动     schtasks /run /tn `"$taskName`""
Write-Host "删除     schtasks /delete /tn `"$taskName`" /f"
Write-Host ''
Read-Host '按回车关闭窗口'
