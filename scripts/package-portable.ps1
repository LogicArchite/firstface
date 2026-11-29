# 打包成可以拷到别的电脑上运行的一份副本
# 用法：
#   powershell -ExecutionPolicy Bypass -File scripts\package-portable.ps1
#   -WithNodeModules  带上 node_modules（对方只需装 Node.js）
#   -WithNodeRuntime  带上 node.exe（完全免安装）
#   -WithData         带上现有数据库与上传文件
param(
  [switch]$WithNodeModules,
  [switch]$WithNodeRuntime,
  [switch]$WithData,
  [string]$OutDir = ''
)

$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $OutDir) { $OutDir = Join-Path $root 'dist-package' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$name = "作业提交系统-$stamp"
$stage = Join-Path $OutDir $name

Write-Host "项目目录: $root"
Write-Host "输出目录: $OutDir"
New-Item -ItemType Directory -Path $stage -Force | Out-Null

$excludeDirs = @('node_modules', 'shots', '.edge-profile', 'dist-package', '.git', 'storage\chunks')
if (-not $WithData) { $excludeDirs += 'storage' }

$rcArgs = @($root, $stage, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/XD') + $excludeDirs + @('/XF', '*.log', '.env')
Write-Host '复制文件...'
& robocopy @rcArgs | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy 失败，退出码 $LASTEXITCODE" }

if ($WithData) {
  New-Item -ItemType Directory -Path (Join-Path $stage 'storage\files') -Force | Out-Null
  New-Item -ItemType Directory -Path (Join-Path $stage 'storage\chunks') -Force | Out-Null
}

if ($WithNodeModules) {
  Write-Host '复制 node_modules（约 150MB，请稍等）...'
  $nmArgs = @((Join-Path $root 'node_modules'), (Join-Path $stage 'node_modules'), '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP')
  & robocopy @nmArgs | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "复制 node_modules 失败，退出码 $LASTEXITCODE" }
}

if ($WithNodeRuntime) {
  $nodePath = (Get-Command node).Source
  $nodeDir = Join-Path $stage 'node'
  New-Item -ItemType Directory -Path $nodeDir -Force | Out-Null
  Copy-Item $nodePath (Join-Path $nodeDir 'node.exe') -Force
  Write-Host "已复制 Node 运行时: $nodePath"
}

# 生成一份新的 .env（随机密钥，默认用 SQLite，别人电脑上没有你的 SQL Server）
$secret = -join (1..64 | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
$port = 4000
$envText = @"
# 由打包脚本生成：$stamp
PORT=$port
# 别人电脑上默认用本地 SQLite；要用 SQL Server 改成 auto 并运行 scripts\setup-sqlserver.bat
DB_CLIENT=sqlite
DB_HOST=127.0.0.1
DB_PORT=1433
DB_USER=hw_app
DB_PASSWORD=HwApp#ChangeMe
DB_NAME=renzihao
DB_ENCRYPT=false
JWT_SECRET=$secret
MAX_FILE_MB=2048
CHUNK_SIZE=2097152
"@
$envText | Set-Content -Path (Join-Path $stage '.env') -Encoding UTF8

# 免安装启动脚本
if ($WithNodeRuntime) {
  $bat = @"
@echo off
chcp 65001 >nul
title 作业提交系统
cd /d "%~dp0"
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 4; Start-Process 'http://localhost:$port'"
"%~dp0node\node.exe" server\src\index.js
pause
"@
  $bat | Set-Content -Path (Join-Path $stage '启动系统(免安装).bat') -Encoding UTF8
}

# 精简包也补一个说明
if (-not $WithNodeModules -and -not $WithNodeRuntime) {
  $readme = @"
# 这是精简包
对方电脑需要先安装 Node.js 18 或更高版本（https://nodejs.org 下载 LTS），然后在本目录执行：

    npm install
    双击 启动系统.bat

如果不想让对方装 Node.js，请重新打包时加 -WithNodeRuntime -WithNodeModules。
"@
  $readme | Set-Content -Path (Join-Path $stage '先看我-精简包需要安装Node.txt') -Encoding UTF8
}

Write-Host '压缩...'
$zip = Join-Path $OutDir "$name.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
& tar -a -c -f $zip -C $OutDir $name
if ($LASTEXITCODE -ne 0) { throw "压缩失败，退出码 $LASTEXITCODE" }

$sizeMB = [math]::Round((Get-Item $zip).Length / 1MB, 1)
Write-Host ''
Write-Host "完成: $zip" -ForegroundColor Green
Write-Host "大小: $sizeMB MB"
Write-Host '对方电脑解压后，双击「启动系统(免安装).bat」或「启动系统.bat」即可。'
