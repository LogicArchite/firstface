/**
 * 给当前 SQLite 数据库做一个一致性快照（不影响正在运行的服务）
 * 用法：node scripts/db-snapshot.mjs
 * 输出最后一行是快照文件的完整路径
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'storage', 'dev.sqlite');
if (!fs.existsSync(source)) {
  console.error('找不到数据库文件:', source);
  process.exit(1);
}

const dir = path.join(root, 'storage', 'snapshots');
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const target = path.join(dir, `dev-${stamp}.sqlite`);

const db = new DatabaseSync(source);
// VACUUM INTO 会生成一份完整、一致的副本（包含 WAL 里尚未合并的数据）
db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
db.close();

const size = (fs.statSync(target).size / 1024).toFixed(1);
console.log(`快照已生成: ${target}`);
console.log(`大小: ${size} KB`);
console.log(target);
