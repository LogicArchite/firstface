/**
 * 把当前数据库导出成一个独立的 .sqlite 文件（表结构 + 全部数据）
 * 用法：node scripts/db-export.mjs [输出目录]
 * 默认输出到项目下的「数据库导出」目录
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'storage', 'dev.sqlite');
if (!fs.existsSync(source)) {
  console.error('找不到源数据库:', source);
  process.exit(1);
}

const outDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, '数据库导出');
fs.mkdirSync(outDir, { recursive: true });

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
const target = path.join(outDir, `作业系统-${stamp}.sqlite`);

const db = new DatabaseSync(source);
db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all();
let total = 0;
const rows = [];
for (const { name } of tables) {
  const n = Number(db.prepare(`SELECT COUNT(*) AS c FROM ${name}`).get().c);
  total += n;
  if (n > 0) rows.push(`${String(name).padEnd(20)} ${n}`);
}
db.close();

console.log(`导出完成: ${target}`);
console.log(`大小: ${(fs.statSync(target).size / 1024).toFixed(1)} KB`);
console.log(`表: ${tables.length} 张   数据: ${total} 行`);
console.log('');
for (const line of rows) console.log('  ' + line);
console.log('');
console.log(target);
