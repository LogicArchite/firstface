/**
 * 下载 Sysinternals Process Monitor（用于抓取 SQL Server 启动时"找不到的文件"）
 * 用法：node scripts/get-procmon.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, 'tools', 'procmon');
fs.mkdirSync(dir, { recursive: true });
const out = path.join(dir, 'Procmon64.exe');

const urls = [
  'https://live.sysinternals.com/Procmon64.exe',
  'https://download.sysinternals.com/files/ProcessMonitor.zip',
  'https://ghproxy.net/https://github.com/xluo3/ProcessMonitor/releases/download/v1.0/Procmon64.exe',
];

for (const url of urls) {
  try {
    console.log('尝试:', url);
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(120000) });
    console.log('  HTTP', res.status, res.headers.get('content-type'), res.headers.get('content-length'));
    if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 200 * 1024) {
      console.log('  文件太小，跳过:', buf.length);
      continue;
    }
    const isZip = url.endsWith('.zip');
    const target = isZip ? path.join(dir, 'ProcessMonitor.zip') : out;
    fs.writeFileSync(target, buf);
    console.log('  已保存:', target, (buf.length / 1024 / 1024).toFixed(2), 'MB');
    if (isZip) {
      const { execFileSync } = await import('node:child_process');
      execFileSync('tar', ['-xf', target, '-C', dir], { stdio: 'inherit' });
      const found = fs.readdirSync(dir).filter((f) => /procmon/i.test(f));
      console.log('  解压后:', found.join(', '));
    }
    process.exit(0);
  } catch (err) {
    console.log('  失败:', err.message);
  }
}
console.error('全部下载地址失败');
process.exit(1);
