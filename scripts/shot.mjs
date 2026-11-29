/**
 * 页面截图 + 控制台错误采集（通过 CDP）
 * 用法：node scripts/shot.mjs <url> <out.png> [width] [height] [uid] [role]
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

const [url, out, w = '1280', h = '900', uid, role] = process.argv.slice(2);
const token = uid && role ? jwt.sign({ uid: Number(uid), role }, env.JWT_SECRET, { expiresIn: '2h' }) : null;
const CDP = 'http://127.0.0.1:9222';

async function newTarget() {
  const res = await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' });
  return res.json();
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let seq = 0;
    ws.addEventListener('open', () => resolve({ send, close: () => ws.close() }));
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
    function send(method, params = {}) {
      seq += 1;
      const id = seq;
      return new Promise((resolve2, reject2) => {
        pending.set(id, { resolve: resolve2, reject: reject2 });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }
  });
}

const target = await newTarget();
const cdp = await connect(target.webSocketDebuggerUrl);
const problems = [];

// 事件监听需要在 send 里挂载，这里直接监听原始 ws 消息
cdp.onEvent = (fn) => {
  // 由 connect 内部暴露，改为轮询方式不可行，故使用 Runtime 事件缓冲
  void fn;
};

await cdp.send('Runtime.enable');
await cdp.send('Log.enable');
await cdp.send('Page.enable');
await cdp.send('Network.enable');
await cdp.send('Emulation.setDeviceMetricsOverride', {
  width: Number(w),
  height: Number(h),
  deviceScaleFactor: 1,
  mobile: Number(w) < 500,
});

// 通过 Runtime.evaluate 收集页面内错误
await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__errs = []; window.addEventListener('error', e => window.__errs.push(String(e.message))); window.addEventListener('unhandledrejection', e => window.__errs.push('unhandledrejection: ' + String(e.reason)));`,
});

if (token) {
  await cdp.send('Network.setCookie', {
    name: env.JWT_COOKIE || 'hw_token',
    value: token,
    domain: '127.0.0.1',
    path: '/',
    httpOnly: true,
  });
} else {
  await cdp.send('Network.clearBrowserCookies');
}

await cdp.send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, 2600));

const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));

const result = await cdp.send('Runtime.evaluate', {
  expression: `JSON.stringify({ title: document.title, url: location.pathname, errs: window.__errs || [], text: document.body.innerText.slice(0, 260) })`,
  returnByValue: true,
});
const info = JSON.parse(result.result.value);
console.log('PAGE', info.url, '|', info.title);
if (info.errs.length) console.log('ERRORS', JSON.stringify(info.errs));
console.log('TEXT', info.text.replace(/\n+/g, ' | '));
console.log('SHOT', out, fs.statSync(out).size, 'bytes');
cdp.close();
await fetch(`${CDP}/json/close/${target.id}`);
