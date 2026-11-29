# 把 server/src/db/schema.mssql.sql 应用到指定数据库（Windows 身份验证，需 sysadmin）
# 用法：
#   powershell -ExecutionPolicy Bypass -File scripts\apply-schema.ps1 -Database renzihao
#   powershell -ExecutionPolicy Bypass -File scripts\apply-schema.ps1 -Database renzihao -Server ".\SQLEXPRESS"
param(
  [string]$Database = 'renzihao',
  [string]$LoginUser = 'hw_app',
  [string]$LoginPass = 'HwApp#ChangeMe',
  [string]$Server = '.'
)

$ErrorActionPreference = 'Continue'
$schemaFile = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\server\src\db\schema.mssql.sql'))
$log = Join-Path $PSScriptRoot 'apply-schema.log'
function Log($m) { $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m; Add-Content -Path $log -Value $line -Encoding UTF8; Write-Host $line }
Set-Content -Path $log -Value "=== 应用表结构到 [$Database] @ $Server ===" -Encoding UTF8

if (-not (Test-Path -LiteralPath $schemaFile)) {
  Log "找不到建表脚本: $schemaFile"
  exit 1
}
$text = [System.IO.File]::ReadAllText($schemaFile, [System.Text.Encoding]::UTF8)
Log ("建表脚本: $schemaFile （" + $text.Length + " 字符）")

$cs = "Server=$Server;Integrated Security=SSPI;Database=$Database;TrustServerCertificate=True;Connect Timeout=15"
$conn = New-Object System.Data.SqlClient.SqlConnection $cs
$conn.Open()
Log "连接成功: $Database"

$lines = $text -split "\r?\n" | Where-Object { $_ -notmatch '^\s*--' }
$clean = $lines -join "`n"
$statements = @($clean -split ';' | ForEach-Object { $_.Trim() } | Where-Object { $_.Length -gt 0 })
Log ("待执行语句数: " + $statements.Count)

$ok = 0
$failed = 0
foreach ($stmt in $statements) {
  $cmd = $conn.CreateCommand()
  $cmd.CommandText = $stmt
  $cmd.CommandTimeout = 60
  try {
    $cmd.ExecuteNonQuery() | Out-Null
    $ok++
  } catch {
    $failed++
    $msg = $_.Exception.Message
    if ($msg.Length -gt 160) { $msg = $msg.Substring(0, 160) }
    Log ("失败: " + $msg)
  }
}
Log "建表完成: 成功 $ok / 失败 $failed"

$cmd = $conn.CreateCommand()
$cmd.CommandTimeout = 60
try {
  $cmd.CommandText = "IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'$LoginUser') CREATE LOGIN [$LoginUser] WITH PASSWORD = N'$LoginPass', CHECK_POLICY = OFF, CHECK_EXPIRATION = OFF"
  $cmd.ExecuteNonQuery() | Out-Null
  Log "SQL 登录 [$LoginUser] 就绪"
} catch { Log ("创建登录失败: " + $_.Exception.Message) }

try {
  $cmd.CommandText = "IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'$LoginUser') CREATE USER [$LoginUser] FOR LOGIN [$LoginUser]"
  $cmd.ExecuteNonQuery() | Out-Null
  $cmd.CommandText = "ALTER ROLE db_owner ADD MEMBER [$LoginUser]"
  $cmd.ExecuteNonQuery() | Out-Null
  Log "[$LoginUser] 已成为 $Database 的 db_owner"
} catch { Log ("授权失败: " + $_.Exception.Message) }

$cmd.CommandText = "SELECT COUNT(*) FROM sys.tables"
Log ("当前表数量: " + $cmd.ExecuteScalar())
$cmd.CommandText = "SELECT COUNT(*) FROM sys.server_principals WHERE name = N'$LoginUser'"
Log ("登录存在: " + $cmd.ExecuteScalar())
$conn.Close()
Log '=== 完成 ==='
