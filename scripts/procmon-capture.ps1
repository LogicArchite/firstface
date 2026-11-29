# 用 Process Monitor 抓 SQL Server 启动失败时"打不开的文件"
param([switch]$NoPause)

$ErrorActionPreference = 'Continue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '需要管理员权限'; Read-Host; exit 1 }

$root = Split-Path -Parent $PSScriptRoot
$procmon = Join-Path $root 'tools\procmon\Procmon64.exe'
$outDir = Join-Path $root 'scripts\procmon-trace'
New-Item -ItemType Directory -Path $outDir -Force | Out-Null
$pml = Join-Path $outDir 'trace.pml'
$csv = Join-Path $outDir 'trace.csv'

$log = Join-Path $PSScriptRoot 'procmon-capture.log'
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}
Set-Content -Path $log -Value '=== Procmon 抓取 SQL Server 启动 ===' -Encoding UTF8

if (-not (Test-Path -LiteralPath $procmon)) { Say '找不到 Procmon64.exe'; if (-not $NoPause) { Read-Host }; exit 1 }
Say ('procmon: ' + $procmon)

# 清理旧文件
foreach ($f in @($pml, $csv)) { if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue } }

Say '1) 启动 procmon（后台记录）'
try {
  Start-Process -FilePath $procmon -ArgumentList @('/AcceptEula', '/Quiet', '/Minimized', "/BackingFile=$pml") | Out-Null
} catch { Say ('启动失败: ' + $_.Exception.Message) }
Start-Sleep -Seconds 5

Say '2) 触发 SQL Server 启动（预期失败）'
& cmd /c "net start MSSQL`$SQLEXPRESS 2>&1" | ForEach-Object { Say ('    ' + $_) }
Start-Sleep -Seconds 8

Say '3) 停止抓取'
try { & $procmon /Terminate | Out-Null } catch { }
Start-Sleep -Seconds 5

if (-not (Test-Path -LiteralPath $pml)) { Say '没有生成 trace.pml'; if (-not $NoPause) { Read-Host }; exit 1 }
Say ('pml 大小: ' + [math]::Round((Get-Item -LiteralPath $pml).Length / 1MB, 1) + ' MB')

Say '4) 导出 CSV'
try {
  & $procmon "/OpenLog=$pml" "/SaveAs=$csv" | Out-Null
} catch { Say ('导出失败: ' + $_.Exception.Message) }
Start-Sleep -Seconds 8
if (Test-Path -LiteralPath $csv) {
  Say ('CSV 大小: ' + [math]::Round((Get-Item -LiteralPath $csv).Length / 1MB, 1) + ' MB')
} else {
  Say 'CSV 没生成，尝试用 /SaveApplyFilter 再导出一次'
  try { & $procmon "/OpenLog=$pml" "/SaveApplyFilter" "/SaveAs=$csv" | Out-Null } catch { }
  Start-Sleep -Seconds 8
  Say ('CSV 存在: ' + (Test-Path -LiteralPath $csv))
}

Say '完成。'
if (-not $NoPause) { Read-Host '按回车关闭窗口' }
