/**
 * 把本地 SQLite 里的数据迁移到 SQL Server 的指定库（默认 renzihao）
 *
 * 前置条件：SQL Server 已开启 TCP 1433 + 混合身份验证（先跑 scripts\setup-sqlserver.bat）
 * 用法：
 *   node scripts/migrate-sqlite-to-mssql.mjs            # 目标库为空才迁移
 *   node scripts/migrate-sqlite-to-mssql.mjs --force    # 先清空目标表再迁移（谨慎）
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import mssql from 'mssql';

const root = path.resolve(import.meta.dirname, '..');
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(root, '.env'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);

const force = process.argv.includes('--force');
const sqliteFile = path.join(root, 'storage', 'dev.sqlite');
const dbName = env.DB_NAME || 'renzihao';

if (!fs.existsSync(sqliteFile)) {
  console.error(`找不到 SQLite 文件: ${sqliteFile}`);
  process.exit(1);
}

// 迁移顺序：先主表，后引用表
const TABLES = [
  'users',
  'courses',
  'classes',
  'course_teachers',
  'class_members',
  'tasks',
  'collect_tokens',
  'files',
  'uploads',
  'submissions',
  'submission_versions',
  'submission_files',
  'conversations',
  'messages',
  'message_files',
  'notifications',
  'login_logs',
  'audit_logs',
];

const BIT_COLUMNS = new Set([
  'archived', 'note_required', 'allow_late', 'revoked', 'is_late', 'is_featured', 'success',
]);

const sqlite = new DatabaseSync(sqliteFile, { readOnly: true });
const pool = await new mssql.ConnectionPool({
  server: env.DB_HOST || '127.0.0.1',
  port: Number(env.DB_PORT || 1433),
  user: env.DB_USER || 'hw_app',
  password: env.DB_PASSWORD || '',
  database: dbName,
  options: { encrypt: env.DB_ENCRYPT === 'true', trustServerCertificate: true, enableArithAbort: true },
  connectionTimeout: 10000,
  requestTimeout: 60000,
}).connect();
console.log(`源: ${sqliteFile}\n目标: ${env.DB_HOST || '127.0.0.1'}:${env.DB_PORT || 1433}/${dbName}\n`);

function bind(request, name, value) {
  if (value === null || value === undefined) return request.input(name, mssql.NVarChar(mssql.MAX), null);
  if (typeof value === 'boolean') return request.input(name, mssql.Bit, value ? 1 : 0);
  if (typeof value === 'number') return request.input(name, Number.isInteger(value) ? mssql.BigInt : mssql.Float, value);
  return request.input(name, mssql.NVarChar(mssql.MAX), String(value));
}

let total = 0;
let skipped = 0;

if (force) {
  console.log('--force：先清空目标库的全部业务表（按反向顺序）');
  for (const table of [...TABLES].reverse()) {
    try {
      await pool.request().query(`DELETE FROM dbo.${table}`);
    } catch (err) {
      console.log(`  清空 ${table} 失败：${err.message}`);
    }
  }
  console.log('');
}

for (const table of TABLES) {
  const rows = sqlite.prepare(`SELECT * FROM ${table}`).all();

  const existing = await pool.request().query(`SELECT COUNT(*) AS n FROM dbo.${table}`);
  const count = Number(existing.recordset[0].n || 0);
  if (count > 0 && !force) {
    console.log(`${table.padEnd(20)} 目标已有 ${count} 行，跳过（如需覆盖加 --force）`);
    skipped += 1;
    continue;
  }
  if (!rows.length) {
    console.log(`${table.padEnd(20)} 源表为空，跳过`);
    continue;
  }

  const columns = Object.keys(rows[0]).filter((c) => c !== 'id');
  const colList = ['id', ...columns].join(', ');
  const paramList = ['id', ...columns].map((_, i) => `@p${i}`).join(', ');

  await pool.request().query(`SET IDENTITY_INSERT dbo.${table} ON`);
  let inserted = 0;
  for (const row of rows) {
    const request = pool.request();
    const values = [row.id, ...columns.map((c) => row[c])];
    values.forEach((v, i) => bind(request, `p${i}`, v));
    await request.query(`INSERT INTO dbo.${table} (${colList}) VALUES (${paramList})`);
    inserted += 1;
  }
  await pool.request().query(`SET IDENTITY_INSERT dbo.${table} OFF`);
  await pool.request().query(`DBCC CHECKIDENT ('dbo.${table}', RESEED) WITH NO_INFOMSGS`).catch(() => {});
  total += inserted;
  console.log(`${table.padEnd(20)} 迁移 ${inserted} 行`);
}

await pool.close();
sqlite.close();
console.log(`\n完成：共迁移 ${total} 行${skipped ? `，${skipped} 张表因目标非空被跳过` : ''}。`);
console.log('上传的文件不用搬：storage\\files 目录保持不变，数据库里存的是文件名。');
