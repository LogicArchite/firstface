/**
 * 从 sqlservr.exe 中提取它引用的 DLL 名称，并检查这些 DLL 是否存在
 * 用法：node scripts/find-missing-dlls.mjs [exe路径]
 */
import fs from 'node:fs';
import path from 'node:path';

const exe = process.argv[2] || 'C:\\Program Files\\Microsoft SQL Server\\MSSQL17.SQLEXPRESS\\MSSQL\\Binn\\sqlservr.exe';
const binn = path.dirname(exe);
const sys32 = 'C:\\Windows\\System32';
const sysWow = 'C:\\Windows\\SysWOW64';

if (!fs.existsSync(exe)) {
  console.error('找不到 exe:', exe);
  process.exit(1);
}
const buf = fs.readFileSync(exe);
console.log('exe:', exe, (buf.length / 1024 / 1024).toFixed(1), 'MB');

/* 提取 ASCII 与 UTF-16LE 的 DLL 名称 */
const names = new Set();
const ascii = buf.toString('latin1');
for (const m of ascii.matchAll(/[A-Za-z0-9_.\-]{3,60}\.dll/gi)) names.add(m[0]);
const utf16 = buf.toString('utf16le');
for (const m of utf16.matchAll(/[A-Za-z0-9_.\-]{3,60}\.dll/gi)) names.add(m[0]);

const list = [...names].filter((n) => !/\.dll\./i.test(n)).sort();

console.log('引用到的 DLL 名称数量:', list.length, '\n');

const missing = [];
const found = [];
for (const name of list) {
  const candidates = [path.join(binn, name), path.join(sys32, name), path.join(sysWow, name)];
  const hit = candidates.find((p) => fs.existsSync(p));
  if (hit) found.push([name, hit]);
  else missing.push(name);
}

console.log('='.repeat(70));
console.log('❌ 不存在的 DLL（共 ' + missing.length + ' 个）:');
for (const n of missing) console.log('   ' + n);

console.log('\n' + '='.repeat(70));
console.log('✅ 存在的 DLL（共 ' + found.length + ' 个）:');
for (const [n, p] of found) console.log('   ' + n.padEnd(36) + p.replace('C:\\Windows\\System32\\', '<System32>\\').replace(binn, '<Binn>'));

/* 顺带看 Binn 里有没有 sni 系列 */
console.log('\n' + '='.repeat(70));
console.log('Binn 目录里文件名含 sni / ssl 的:');
const binnFiles = fs.readdirSync(binn).filter((f) => /sni|ssl/i.test(f));
console.log(binnFiles.length ? binnFiles.join(', ') : '（无）');
