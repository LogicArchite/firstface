/**
 * 交互式截图：加载页面 → 执行一段脚本 → 截图
 * 用法：node scripts/flow.mjs <url> <out.png> <w> <h> <uid> <role> <jsFile> [waitMs]
 */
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

const [url, out, w = '1280', h = '900', uid, role, scriptFile, wait = '1400'] = process.argv.slice(2);
const token = uid && role ? jwt.sign({ uid: Number(uid), role }, env.JWT_SECRET, { expiresIn: '2h' }) : null;
const CDP = 'http://127.0.0.1:9222';

const target = await (await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })).json();

const ws = new WebSocket(target.webSocketDebuggerUrl);
const pending = new Map();
let seq = 0;
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    seq += 1;
    pending.set(seq, { resolve, reject });
    ws.send(JSON.stringify({ id: seq, method, params }));
  });

await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve: r, reject: j } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) j(new Error(msg.error.message));
      else r(msg.result);
    }
  });
});

await send('Runtime.enable');
await send('Page.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: Number(w), height: Number(h), deviceScaleFactor: 1, mobile: Number(w) < 500 });
if (token) {
  await send('Network.setCookie', { name: env.JWT_COOKIE || 'hw_token', value: token, domain: '127.0.0.1', path: '/', httpOnly: true });
} else {
  await send('Network.clearBrowserCookies');
}

await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, 2200));

if (scriptFile && fs.existsSync(scriptFile)) {
  const source = fs.readFileSync(scriptFile, 'utf8');
  const res = await send('Runtime.evaluate', { expression: `(async () => { ${source} })()`, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) console.log('SCRIPT_ERROR', JSON.stringify(res.exceptionDetails).slice(0, 400));
  else console.log('SCRIPT_RESULT', JSON.stringify(res.result?.value ?? null));
  await new Promise((r) => setTimeout(r, Number(wait)));
}

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
const info = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ url: location.pathname, text: document.body.innerText.slice(0, 300) })`,
  returnByValue: true,
});
console.log('PAGE', info.result.value);
console.log('SHOT', out, fs.statSync(out).size, 'bytes');
ws.close();
await fetch(`${CDP}/json/close/${target.id}`);
