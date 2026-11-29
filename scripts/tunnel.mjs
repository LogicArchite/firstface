/**
 * 一键开启公网访问（Cloudflare 快速隧道）
 * 1) 启动 cloudflared，把本机 4000 端口映射成 https://xxx.trycloudflare.com
 * 2) 自动把该地址写入 .env 的 PUBLIC_URL（二维码会指向它）
 * 3) 提示重启系统
 *
 * 用法：node scripts/tunnel.mjs   （或双击 开启公网访问.bat）
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const envPath = path.join(root, '.env');
const exe = path.join(root, 'tools', 'cloudflared.exe');

if (!fs.existsSync(exe)) {
  console.error('找不到 tools\\\\cloudflared.exe，请先运行：node scripts/get-cloudflared.mjs');
  process.exit(1);
}

const envText = fs.readFileSync(envPath, 'utf8');
const portMatch = envText.match(/^PORT\s*=\s*(\d+)/m);
const port = portMatch ? portMatch[1] : '4000';

console.log('');
console.log('  正在建立 Cloudflare 隧道（首次连接约 5-15 秒）…');
console.log('  提示：这个窗口要一直开着，关掉公网地址就失效了。');
console.log('');

const child = spawn(exe, ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});

let found = null;
let buffer = '';

function handle(chunk) {
  const text = chunk.toString('utf8');
  if (!found) process.stdout.write(text);
  buffer += text;
  if (found) return;
  const m = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!m) return;
  found = m[0];

  // 写回 .env
  const lines = fs
    .readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => !/^\s*#?\s*PUBLIC_URL\s*=/.test(line));
  lines.push(`PUBLIC_URL=${found}`);
  fs.writeFileSync(envPath, `${lines.filter((l, i, arr) => !(l === '' && i === arr.length - 1)).join('\n')}\n`, 'utf8');

  console.log('');
  console.log('============================================================');
  console.log('  公网地址已就绪：');
  console.log('    ' + found);
  console.log('');
  console.log('  已写入 .env 的 PUBLIC_URL。');
  console.log('  现在请：关掉系统窗口 → 重新双击「启动系统.bat」→ 二维码就会指向这个地址。');
  console.log('');
  console.log('  注意：这个地址每次重启隧道都会变；关掉本窗口即断开公网访问。');
  console.log('============================================================');
  console.log('');
}

child.stdout.on('data', handle);
child.stderr.on('data', handle);

child.on('exit', (code) => {
  console.log(`\n隧道已退出（code ${code}）`);
  process.exit(0);
});

process.on('SIGINT', () => {
  child.kill();
  process.exit(0);
});
