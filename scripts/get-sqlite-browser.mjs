/**
 * 下载 DB Browser for SQLite 便携版到 tools/ 并解压
 * 用法：node scripts/get-sqlite-browser.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const toolsDir = path.join(root, 'tools');
fs.mkdirSync(toolsDir, { recursive: true });

const CANDIDATES = [
  'https://download.sqlitebrowser.org/DB.Browser.for.SQLite-v3.13.1-win64.zip',
  'https://download.sqlitebrowser.org/DB.Browser.for.SQLite-v3.13.1-win64.msi',
  'https://ghproxy.net/https://github.com/sqlitebrowser/sqlitebrowser/releases/download/v3.13.1/DB.Browser.for.SQLite-v3.13.1-win64.zip',
];

async function probe(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(20000) });
    return { ok: res.ok, status: res.status, size: Number(res.headers.get('content-length') || 0) };
  } catch (err) {
    return { ok: false, status: 0, size: 0, error: err.message };
  }
}

let chosen = null;
for (const url of CANDIDATES) {
  const info = await probe(url);
  console.log(`探测 ${url.split('/')[2]} -> ${info.status} ${(info.size / 1024 / 1024).toFixed(1)} MB`);
  if (info.ok && info.size > 5 * 1024 * 1024) {
    chosen = url;
    break;
  }
}

if (!chosen) {
  console.error('\n所有下载地址都不可用。');
  process.exit(1);
}

const isZip = chosen.endsWith('.zip');
const outFile = path.join(toolsDir, isZip ? 'dbbrowser.zip' : 'dbbrowser.msi');
console.log('\n下载中:', chosen);
const res = await fetch(chosen, { redirect: 'follow', signal: AbortSignal.timeout(600000) });
if (!res.ok) {
  console.error('下载失败 HTTP', res.status);
  process.exit(1);
}
const buf = Buffer.from(await res.arrayBuffer());
fs.writeFileSync(outFile, buf);
console.log('已保存:', outFile, (buf.length / 1024 / 1024).toFixed(1), 'MB');

if (isZip) {
  const dest = path.join(toolsDir, 'dbbrowser');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  console.log('解压到:', dest);
  execFileSync('tar', ['-xf', outFile, '-C', dest], { stdio: 'inherit' });
  const exe = findExe(dest);
  console.log(exe ? `\n主程序: ${exe}` : '\n解压完成，但没找到 exe，请手动查看目录');
} else {
  console.log('这是 msi 安装包，请双击安装。');
}

function findExe(dir) {
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const p = path.join(cur, entry.name);
      if (entry.isDirectory()) stack.push(p);
      else if (/\.exe$/i.test(entry.name)) return p;
    }
  }
  return null;
}
