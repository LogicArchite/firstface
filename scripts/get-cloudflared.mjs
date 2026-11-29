/**
 * 下载 cloudflared.exe 到 tools/ 目录（走 ghproxy 镜像，国内可下载）
 * 用法：node scripts/get-cloudflared.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'tools');
const outFile = path.join(outDir, 'cloudflared.exe');
fs.mkdirSync(outDir, { recursive: true });

const urls = [
  'https://ghproxy.net/https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe',
  'https://gh-proxy.com/https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe',
  'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe',
];

for (const url of urls) {
  try {
    console.log('尝试下载:', url.split('/')[2]);
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(600000) });
    if (!res.ok) {
      console.log('  HTTP', res.status);
      continue;
    }
    const total = Number(res.headers.get('content-length') || 0);
    const chunks = [];
    let received = 0;
    for await (const chunk of res.body) {
      chunks.push(chunk);
      received += chunk.length;
      if (total) process.stdout.write(`\r  ${(received / 1024 / 1024).toFixed(1)} / ${(total / 1024 / 1024).toFixed(1)} MB`);
    }
    process.stdout.write('\n');
    const buf = Buffer.concat(chunks);
    if (buf.length < 10 * 1024 * 1024) {
      console.log('  文件太小，可能不是有效程序，跳过');
      continue;
    }
    fs.writeFileSync(outFile, buf);
    console.log('已保存:', outFile, (buf.length / 1024 / 1024).toFixed(1), 'MB');
    process.exit(0);
  } catch (err) {
    console.log('  失败:', err.message);
  }
}
console.log('全部下载失败，请手动下载 cloudflared-windows-amd64.exe 放到 tools\\cloudflared.exe');
process.exit(1);
