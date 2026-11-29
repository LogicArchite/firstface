/** 验证账号能否登录（自动识别图形验证码）
 *  用法：node scripts/verify-login.mjs role identifier password
 *        set BASE_URL=https://xxx.trycloudflare.com  node scripts/verify-login.mjs ...
 */
const [role, identifier, password] = process.argv.slice(2);
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';

const cap = await (await fetch(`${BASE}/api/auth/captcha`)).json();
const svg = Buffer.from(cap.image.split(',')[1], 'base64').toString('utf8');
const code = [...svg.matchAll(/<text[^>]*>([^<])<\/text>/g)].map((m) => m[1]).join('');

const res = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ identifier, password, role, captchaId: cap.id, captchaCode: code }),
});
const data = await res.json().catch(() => ({}));
const cookie = res.headers.get('set-cookie');
if (res.ok) {
  // 再带 cookie 请求一次 /auth/me，确认会话在 HTTPS 下可用
  const me = await fetch(`${BASE}/api/auth/me`, { headers: { cookie: cookie || '' } });
  const meData = await me.json().catch(() => ({}));
  console.log(`OK  ${role}  ${identifier}  ->  ${data.user.name}（${data.user.status}）`);
  console.log(`    cookie 会话: /auth/me -> ${me.status} ${meData.user ? meData.user.name : ''}`);
} else {
  console.log(`FAIL ${role} ${identifier} -> HTTP ${res.status} ${data.message || ''}`);
}
