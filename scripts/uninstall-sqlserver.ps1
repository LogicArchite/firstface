# 卸载本机已安装的 SQL Server 实例（需要管理员权限，操作不可逆）
# 用法：
#   powershell -ExecutionPolicy Bypass -File scripts\uninstall-sqlserver.ps1
#   ... -Instance MSSQLSERVER -RemoveData -Force      # 不再询问，直接卸载并清理数据目录
param(
  [string]$Instance = '',
  [switch]$RemoveData,
  [switch]$Force
)

$ErrorActionPreference = 'Continue'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host '需要管理员权限：请右键「卸载SQLServer.bat」→ 以管理员身份运行。' -ForegroundColor Yellow
  Read-Host '按回车退出'
  exit 1
}

$log = Join-Path $PSScriptRoot 'uninstall-sqlserver.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 卸载 SQL Server ===' -Encoding UTF8

# 1) 列出已安装实例
$instances = @()
try {
  $names = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\Instance Names\SQL' -ErrorAction Stop
  foreach ($p in $names.PSObject.Properties) {
    if ($p.Name -like 'PS*') { continue }
    $instances += [pscustomobject]@{ Name = $p.Name; Key = $p.Value }
  }
} catch { }

if (-not $instances.Count) {
  Say '注册表里没有找到任何 SQL Server 实例（可能已经卸载）。'
  $svc = Get-Service -Name 'MSSQLSERVER' -ErrorAction SilentlyContinue
  if ($svc) { Say ('但服务 MSSQLSERVER 仍存在，状态: ' + $svc.Status) }
  Read-Host '按回车退出'
  exit 0
}

Say '已安装的实例：'
foreach ($i in $instances) { Say ('  ' + $i.Name + '  (' + $i.Key + ')') }

if (-not $Instance) {
  $Instance = Read-Host '输入要卸载的实例名（直接回车 = 第一个）'
  if (-not $Instance) { $Instance = $instances[0].Name }
}

$target = $instances | Where-Object { $_.Name -eq $Instance } | Select-Object -First 1
if (-not $target) {
  Say ("找不到实例 [$Instance]，退出。")
  Read-Host '按回车退出'
  exit 1
}
Say ("目标实例: " + $target.Name)

# 2) 收集要删除的内容（卸载后注册表就没了，先记下来）
$dataDir = $null
$logDir = $null
try {
  $params = Get-ItemProperty ("HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\$($target.Key)\MSSQLServer\Parameters") -ErrorAction Stop
  foreach ($p in $params.PSObject.Properties) {
    if ($p.Name -notlike 'SQLArg*') { continue }
    $v = [string]$p.Value
    if ($v -like '-d*') { $dataDir = Split-Path -Parent $v.Substring(2) }
    if ($v -like '-e*') { $logDir = Split-Path -Parent $v.Substring(2) }
  }
} catch { }

$serviceName = if ($target.Name -eq 'MSSQLSERVER') { 'MSSQLSERVER' } else { "MSSQL`$$($target.Name)" }
$svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue

Say ''
Say '将要执行：'
Say ("  实例      : " + $target.Name)
Say ("  服务      : " + $serviceName + '  (状态: ' + $(if ($svc) { $svc.Status } else { '不存在' }) + ')')
Say ("  数据目录  : " + $(if ($dataDir) { $dataDir } else { '（未能读取）' }))
Say ("  日志目录  : " + $(if ($logDir) { $logDir } else { '（未能读取）' }))
Say '  卸载方式  : setup.exe /ACTION=UNINSTALL /QS'
if ($RemoveData) { Say '  额外动作  : 卸载完成后删除上面的数据/日志目录' }
Say ''
Say '注意：这是不可逆操作。你数据库里的 renzihao 是空库，删除不影响网站（网站跑在 SQLite 上）。'

if (-not $Force) {
  $answer = Read-Host '确认卸载请输入 YES（其它任意内容取消）'
  if ($answer -ne 'YES') { Say '已取消。'; Read-Host '按回车退出'; exit 0 }
}

# 3) 找到 setup.exe（版本无关：自动扫描 Setup Bootstrap 目录）
$setup = $null
$msRoot = 'C:\Program Files\Microsoft SQL Server'
if (Test-Path -LiteralPath $msRoot) {
  $setup = Get-ChildItem -LiteralPath $msRoot -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'Setup Bootstrap' } |
    Where-Object { Test-Path -LiteralPath $_ } |
    ForEach-Object { Get-ChildItem -LiteralPath $_ -Directory -ErrorAction SilentlyContinue } |
    ForEach-Object { Join-Path $_.FullName 'setup.exe' } |
    Where-Object { Test-Path -LiteralPath $_ } |
    Sort-Object -Descending |
    Select-Object -First 1
}
if (-not $setup) {
  Say '找不到 SQL Server 安装程序（setup.exe），无法自动卸载。'
  Say '请到「控制面板 → 程序和功能 → Microsoft SQL Server 20xx → 删除」手动卸载。'
  Read-Host '按回车退出'
  exit 1
}
Say ("使用安装程序: " + $setup)

# 4) 执行卸载（静默）
Say '开始卸载（可能需要 5-15 分钟，请勿关闭窗口）...'
$exitCode = $null
try {
  $proc = Start-Process -FilePath $setup -ArgumentList @(
    '/ACTION=UNINSTALL',
    '/FEATURES=SQLENGINE',
    "/INSTANCENAME=$($target.Name)",
    '/QS',
    '/IACCEPTSQLSERVERLICENSETERMS'
  ) -Wait -PassThru
  $exitCode = $proc.ExitCode
  Say ('setup.exe 退出码: ' + $proc.ExitCode)
} catch {
  Say ('调用 setup.exe 失败: ' + $_.Exception.Message)
}

Start-Sleep -Seconds 3
$svcAfter = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
Say ('卸载后服务状态: ' + $(if ($svcAfter) { $svcAfter.Status } else { '已删除' }))

# 5) 查看 setup 摘要
$summaryDirs = @(
  'C:\Program Files\Microsoft SQL Server\150\Setup Bootstrap\Log\Summary.txt',
  'C:\Program Files\Microsoft SQL Server\160\Setup Bootstrap\Log\Summary.txt'
)
foreach ($s in $summaryDirs) {
  if (Test-Path -LiteralPath $s) {
    Say ("--- " + $s + " 末尾 15 行 ---")
    Get-Content -LiteralPath $s -Tail 15 -ErrorAction SilentlyContinue | ForEach-Object { Say ('    ' + $_) }
    break
  }
}

# 6) 可选：清理数据/日志目录
if ($RemoveData) {
  foreach ($dir in @($dataDir, $logDir)) {
    if ($dir -and (Test-Path -LiteralPath $dir)) {
      try { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction Stop; Say ('已删除目录: ' + $dir) }
      catch { Say ('删除失败(可手动删): ' + $dir + ' -> ' + $_.Exception.Message) }
    }
  }
  # 实例根目录（D:\shujuku5\MSSQL15.MSSQLSERVER 这类）
  if ($dataDir) {
    $instRoot = Split-Path -Parent $dataDir
    if ($instRoot -and (Test-Path -LiteralPath $instRoot)) {
      $left = Get-ChildItem -LiteralPath $instRoot -ErrorAction SilentlyContinue
      if (-not $left) {
        try { Remove-Item -LiteralPath $instRoot -Recurse -Force -ErrorAction Stop; Say ('已删除空目录: ' + $instRoot) } catch { }
      } else {
        Say ('实例根目录仍有文件，保留: ' + $instRoot)
      }
    }
  }
}

Say ''
Say '卸载流程结束。'
Say '下一步如果你要重装：运行 SQL Server 安装程序 → 全新安装 → 完成后双击 deploy\安装后一键配置.bat'
Read-Host '按回车关闭窗口'
