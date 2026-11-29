# 放行 Windows 防火墙 TCP 端口（默认 4000），让同一局域网的其他电脑/手机能访问
# 需要管理员权限
param([int]$Port = 4000)

$ErrorActionPreference = 'Continue'
$ruleName = "作业提交系统 TCP $Port"

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Write-Host '需要管理员权限。请右键本文件 → 以管理员身份运行，或使用「开放局域网访问.bat」。' -ForegroundColor Yellow
  Start-Sleep -Seconds 4
  exit 1
}

Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Any -Description '作业提交系统 Web 访问' | Out-Null

$rule = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
Write-Host ("防火墙规则: " + $(if ($rule) { "已创建并启用（TCP $Port，入站允许）" } else { "创建失败" }))

$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254*' -and $_.PrefixOrigin -ne 'WellKnown' }
Write-Host ''
Write-Host '本机可用地址（同一局域网内的其他设备用这些地址访问）:' -ForegroundColor Cyan
foreach ($ip in $ips) {
  Write-Host ("  http://" + $ip.IPAddress + ":$Port" + "   [" + $ip.InterfaceAlias + "]")
}
Write-Host ''
Write-Host '提示：二维码里的地址要与上面其中一个完全一致；如果不同，修改 .env 的 PUBLIC_URL 后重启系统。' -ForegroundColor DarkGray
Start-Sleep -Seconds 3
