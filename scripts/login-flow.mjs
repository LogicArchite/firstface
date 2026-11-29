/**
 * 真实登录流程验证：走完整 UI（选身份 → 填账号 → 解图形验证码 → 登录）
 * 用法：node scripts/login-flow.mjs [role] [identifier] [password] [out.png]
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const [role = 'teacher', identifier = 'zhang@hw.local', password = 'Teacher@123', out = 'shots/login-success.png'] =
  process.argv.slice(2);
const CDP = 'http://127.0.0.1:9222';
const BASE = 'http://127.0.0.1:4000';

const target = await (await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
const pending = new Map();
const events = [];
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
    } else if (msg.method) {
      events.push(msg);
    }
  });
});

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Network.clearBrowserCookies');

const evaluate = async (expression, awaitPromise = false) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
  if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails).slice(0, 300));
  return res.result?.value;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await send('Page.navigate', { url: `${BASE}/login` });
await sleep(2000);

console.log('STEP 选择身份', role);
await evaluate(`
  (() => {
    const label = ${JSON.stringify(role === 'student' ? '我是学生' : role === 'admin' ? '管理员登录' : '我是老师')};
    const el = [...document.querySelectorAll('button, a')].find((b) => b.textContent.includes(label));
    if (!el) return 'not-found';
    el.click();
    return 'ok';
  })()
`);
await sleep(900);

// 触发一次验证码刷新，并抓取这次响应的 id 与 SVG
const before = events.filter((e) => e.method === 'Network.responseReceived' && e.params.response.url.includes('/api/auth/captcha')).length;
await evaluate(`
  (() => {
    const btn = document.querySelector('button[title="点击刷新验证码"]');
    if (btn) btn.click();
    return !!btn;
  })()
`);
await sleep(1200);

const responses = events.filter(
  (e) => e.method === 'Network.responseReceived' && e.params.response.url.includes('/api/auth/captcha'),
);
const last = responses[responses.length - 1];
if (!last) throw new Error('没有捕获到验证码响应');
const bodyRes = await send('Network.getResponseBody', { requestId: last.params.requestId });
const captcha = JSON.parse(bodyRes.body);
const svg = Buffer.from(captcha.image.split(',')[1], 'base64').toString('utf8');
const chars = [...svg.matchAll(/<text[^>]*>([^<])<\/text>/g)].map((m) => m[1]).join('');
console.log('STEP 验证码解析', chars, '（响应数', responses.length, '刷新前', before, '）');

const fill = async (selector, value) =>
  evaluate(`
    (() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return 'no-el';
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return 'ok';
    })()
  `);

await fill('input[autocomplete="username"]', identifier);
await fill('input[autocomplete="current-password"]', password);
await fill('input[placeholder="图形验证码"]', chars);
await sleep(300);

await evaluate(`
  (() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '登录');
    if (!btn) return 'no-button';
    btn.click();
    return 'clicked';
  })()
`);
await sleep(2600);

const state = await evaluate(`JSON.stringify({ url: location.pathname, text: document.body.innerText.slice(0, 200) })`);
console.log('RESULT', state);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log('SHOT', out, fs.statSync(out).size, 'bytes');

ws.close();
await fetch(`${CDP}/json/close/${target.id}`);
