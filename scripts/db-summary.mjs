/** 打印当前 SQLite 数据库的表与行数：node scripts/db-summary.mjs */
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';

const file = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(import.meta.dirname, '..', 'storage', 'dev.sqlite');
if (!fs.existsSync(file)) {
  console.log('找不到数据库文件:', file);
  process.exit(1);
}
const db = new DatabaseSync(file, { readOnly: true });
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all();

let total = 0;
console.log(`数据库文件: ${file}`);
console.log(`大小: ${(fs.statSync(file).size / 1024).toFixed(1)} KB\n`);
for (const { name } of tables) {
  const n = db.prepare(`SELECT COUNT(*) AS c FROM ${name}`).get().c;
  total += Number(n);
  if (Number(n) > 0) console.log(String(name).padEnd(22), n);
}
console.log('\n表数量', tables.length, ' 总行数', total);
db.close();
