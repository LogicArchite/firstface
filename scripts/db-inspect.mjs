/** 全面检查本地 SQLite 数据库的结构与内容，判断是否是一套完整的关系型数据库设计 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const file = path.join(root, 'storage', 'dev.sqlite');
const db = new DatabaseSync(file, { readOnly: true });

const tables = db
  .prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all();

console.log('数据库文件:', file);
console.log('文件大小:', (fs.statSync(file).size / 1024).toFixed(1), 'KB');
console.log('表数量:', tables.length);

let totalRows = 0;
let totalCols = 0;
let fkCount = 0;
let idxCount = 0;
let uniqueCount = 0;

const fkDetail = [];
for (const t of tables) {
  const cols = db.prepare(`PRAGMA table_info(${t.name})`).all();
  const fks = db.prepare(`PRAGMA foreign_key_list(${t.name})`).all();
  const idx = db.prepare(`PRAGMA index_list(${t.name})`).all();
  const rows = db.prepare(`SELECT COUNT(*) c FROM ${t.name}`).get().c;

  totalRows += Number(rows);
  totalCols += cols.length;
  fkCount += fks.length;
  idxCount += idx.length;
  uniqueCount += idx.filter((i) => i.unique).length;
  for (const f of fks) fkDetail.push(`${t.name}.${f.from} → ${f.table}.${f.to}`);

  const pk = cols.filter((c) => c.pk > 0).map((c) => c.name).join(', ');
  console.log(`\n[${t.name}]  行数 ${rows}  列 ${cols.length}  外键 ${fks.length}  索引 ${idx.length}  主键 ${pk || '（无）'}`);
  console.log('   列: ' + cols.map((c) => `${c.name}:${c.type || 'ANY'}${c.notnull ? '!' : ''}`).join(', '));
}

console.log('\n================ 统计 ================');
console.log(`表 ${tables.length} 张 / 列 ${totalCols} 个 / 外键 ${fkCount} 条 / 索引 ${idxCount} 个（唯一索引 ${uniqueCount}）/ 总行数 ${totalRows}`);

const indexes = db.prepare("SELECT name, tbl_name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL ORDER BY tbl_name").all();
console.log('\n显式创建的索引:');
for (const i of indexes) console.log('   ' + i.tbl_name + ' . ' + i.name);

console.log('\n外键关系:');
for (const f of fkDetail) console.log('   ' + f);

const views = db.prepare("SELECT name FROM sqlite_master WHERE type='view'").all();
console.log('\n视图数量: ' + views.length);

const fkPragma = db.prepare('PRAGMA foreign_keys').get();
console.log('当前连接 foreign_keys pragma: ' + JSON.stringify(fkPragma));

db.close();
