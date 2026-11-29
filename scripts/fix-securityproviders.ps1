# 修复 Windows 安全提供程序列表中被删除的 schannel.dll（修复 TLS/SSL 失能）
# 现象：SQL Server 启动报 TDSSNIClient initialization failed with error 0x2（找不到文件）
#       sqlcmd/ODBC 报「安全包中没有可用的凭证」
# 需要管理员权限
param([switch]$FullDefault, [switch]$NoRestart, [switch]$NoPause)

$ErrorActionPreference = 'Continue'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host '需要管理员权限：请右键「修复TLS安全包.bat」→ 以管理员身份运行。' -ForegroundColor Yellow
  Read-Host '按回车退出'
  exit 1
}

$log = Join-Path $PSScriptRoot 'fix-securityproviders.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 修复 SecurityProviders ===' -Encoding UTF8

$key = 'HKLM:\SYSTEM\CurrentControlSet\Control\SecurityProviders'
$before = (Get-ItemProperty -Path $key -ErrorAction SilentlyContinue).SecurityProviders
Say ("修改前: [" + $before + "]")

if ($before -like '*schannel.dll*') {
  Say 'schannel.dll 已存在，不需要修复。'
} else {
  $items = @()
  if ($before) { $items = $before -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ } }

  if ($FullDefault) {
    $items = @('msapsspc.dll', 'schannel.dll', 'digest.dll', 'msnsspc.dll')
    Say '使用完整默认列表（-FullDefault）'
  } else {
    if (-not ($items -contains 'schannel.dll')) { $items += 'schannel.dll' }
  }

  # 去重并保持顺序
  $seen = @{}
  $final = @()
  foreach ($i in $items) {
    $k = $i.ToLower()
    if (-not $seen.ContainsKey($k)) { $seen[$k] = $true; $final += $i }
  }
  $value = ($final -join ', ')
  Say ("写入后: [" + $value + "]")
  try {
    Set-ItemProperty -Path $key -Name SecurityProviders -Value $value -Type String -ErrorAction Stop
    $after = (Get-ItemProperty -Path $key -ErrorAction SilentlyContinue).SecurityProviders
    Say ("已写入，读回: [" + $after + "]")
  } catch {
    Say ('写入失败: ' + $_.Exception.Message)
    Read-Host '按回车退出'
    exit 1
  }
}

# 尝试重启 SQL Server 看是否立刻生效（一般需要重启系统后 LSA 才重新加载）
if (-not $NoRestart) {
  Say '--- 尝试重启 SQL Server 服务 ---'
  $svc = Get-Service MSSQLSERVER -ErrorAction SilentlyContinue
  if ($svc) {
    try {
      if ($svc.Status -ne 'Stopped') { Stop-Service MSSQLSERVER -Force -ErrorAction Stop; $svc.WaitForStatus('Stopped', '00:01:00') }
      Start-Service MSSQLSERVER -ErrorAction Stop
      $deadline = (Get-Date).AddSeconds(60)
      do { Start-Sleep -Seconds 2; $svc.Refresh() } while ($svc.Status -ne 'Running' -and (Get-Date) -lt $deadline)
      $svc.Refresh()
      Say ('服务状态: ' + $svc.Status)
      if ($svc.Status -eq 'Running') {
        $port = Test-NetConnection -ComputerName 127.0.0.1 -Port 1433 -InformationLevel Quiet -WarningAction SilentlyContinue
        Say ('1433 监听: ' + $port)
      } else {
        Say '仍未启动：需要重启电脑让 LSA 重新加载安全提供程序列表。'
      }
    } catch { Say ('启动失败: ' + $_.Exception.Message) }
  }
}

Write-Host ''
Write-Host '完成。' -ForegroundColor Green
Write-Host '如果 SQL Server 仍未启动，请重启电脑后再试（安全提供程序列表由 LSA 在系统启动时加载）。' -ForegroundColor Yellow
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
