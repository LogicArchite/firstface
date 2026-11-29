/** 通过教师接口生成一个二维码收集令牌，输出 H5 地址（供截图/手机测试） */
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';

const root = path.resolve(import.meta.dirname, '..');
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(root, '.env'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const base = `http://127.0.0.1:${env.PORT || 4000}`;
const taskId = process.argv[2] || '1';
const token = jwt.sign({ uid: 2, role: 'teacher' }, env.JWT_SECRET, { expiresIn: '2h' });

const res = await fetch(`${base}/api/teacher/tasks/${taskId}/qr`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify({ ttlMinutes: 120 }),
});
const data = await res.json();
if (!res.ok) {
  console.error('FAIL', res.status, data);
  process.exit(1);
}
console.log(data.url);
