# 修复 LSA 的 Security Packages 列表（被清空导致 schannel 无法加载、TLS 全面失效）
# 现象：SQL Server 启动报 TDSSNIClient initialization failed 0x2 / 服务特定错误 2
#       sqlcmd 报「安全包中没有可用的凭证」
# 需要管理员权限，改完必须重启电脑才生效
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限' -ForegroundColor Yellow; Read-Host '按回车退出'; exit 1 }

$log = Join-Path $PSScriptRoot 'fix-lsa-packages.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== 修复 LSA Security Packages ===' -Encoding UTF8

$key = 'HKLM:\SYSTEM\CurrentControlSet\Control\Lsa'
$current = (Get-ItemProperty -Path $key -Name 'Security Packages' -ErrorAction SilentlyContinue).'Security Packages'
Say ('修改前: [' + ($current -join ' | ') + ']')

# Windows 标准列表（顺序保持不变）
$standard = @('kerberos', 'msv1_0', 'schannel', 'wdigest', 'tspkg', 'pku2u', 'cloudap')

$existing = @()
if ($current) { $existing = @($current | Where-Object { $_ -and $_.Trim() -ne '' } | ForEach-Object { $_.Trim() }) }

$merged = @()
$seen = @{}
foreach ($p in ($existing + $standard)) {
  $k = $p.ToLower()
  if (-not $seen.ContainsKey($k)) { $seen[$k] = $true; $merged += $p }
}

Say ('写入值: [' + ($merged -join ' | ') + ']')
try {
  New-ItemProperty -Path $key -Name 'Security Packages' -PropertyType MultiString -Value $merged -Force -ErrorAction Stop | Out-Null
} catch {
  Say ('写入失败: ' + $_.Exception.Message)
  if (-not $NoPause) { Read-Host '按回车退出' }
  exit 1
}

$after = (Get-ItemProperty -Path $key -Name 'Security Packages' -ErrorAction SilentlyContinue).'Security Packages'
Say ('读回: [' + ($after -join ' | ') + ']')
if (($after -join ',') -notlike '*schannel*') { Say '警告：读回值里没有 schannel！' }

Say ''
Say '修复完成，必须重启电脑才会生效（LSA 在系统启动时加载安全包）。'
Say '重启后：SQL Server 实例应能正常启动，sqlcmd / ODBC 也能正常连接。'
Say ''
Say '重启命令（也可以自己点开始菜单重启）：'
Say '    shutdown /r /t 0'

Write-Host ''
Write-Host '已写入注册表，请重启电脑。' -ForegroundColor Green
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
