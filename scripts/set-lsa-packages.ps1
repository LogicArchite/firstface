# 把 LSA Security Packages 写成干净的标准列表（不含空项）
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host '按回车退出'; exit 1 }

$log = Join-Path $PSScriptRoot 'fix-lsa-packages.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}

$key = 'HKLM:\SYSTEM\CurrentControlSet\Control\Lsa'
$target = [string[]]@('kerberos', 'msv1_0', 'schannel', 'wdigest', 'tspkg', 'pku2u', 'cloudap')

Say ('当前: [' + (((Get-ItemProperty -Path $key -Name 'Security Packages' -ErrorAction SilentlyContinue).'Security Packages') -join ' | ') + ']')
try {
  Set-ItemProperty -Path $key -Name 'Security Packages' -Value $target -Type MultiString -ErrorAction Stop
} catch {
  Say ('写入失败: ' + $_.Exception.Message); if (-not $NoPause) { Read-Host }; exit 1
}

$after = (Get-ItemProperty -Path $key -Name 'Security Packages' -ErrorAction SilentlyContinue).'Security Packages'
Say ('读回: [' + ($after -join ' | ') + ']')

$empties = @($after | Where-Object { -not $_ -or $_.Trim() -eq '' })
if ($empties.Count -gt 0) { Say ('警告：仍有 ' + $empties.Count + ' 个空项') } else { Say 'OK：没有空项，列表干净' }
if (($after -join ',') -notlike '*schannel*') { Say '警告：缺少 schannel' } else { Say 'OK：schannel 在列表中' }

Say ''
Say '请重启电脑，然后告诉我，我会接着把 SQL Server 和网站配好。'
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
