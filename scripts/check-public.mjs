/** 公网地址自检：登录页、静态资源、H5 接口
 *  用法：set BASE_URL=https://xxx.trycloudflare.com&& node scripts/check-public.mjs
 */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const token = process.argv[2];

const t0 = Date.now();
const home = await fetch(`${BASE}/login`);
const html = await home.text();
const assets = [...html.matchAll(/\/assets\/[A-Za-z0-9._-]+/g)].map((m) => m[0]);
console.log(`登录页      ${home.status}  ${html.length} 字节  ${Date.now() - t0}ms`);

for (const asset of [...new Set(assets)]) {
  const res = await fetch(`${BASE}${asset}`);
  const bytes = (await res.arrayBuffer()).byteLength;
  console.log(`静态资源    ${res.status}  ${bytes} 字节  ${asset}`);
}

const health = await fetch(`${BASE}/api/health`);
console.log(`健康检查    ${health.status}  ${(await health.text()).slice(0, 120)}`);

if (token) {
  const h5 = await fetch(`${BASE}/api/h5/${token}`);
  console.log(`H5 任务接口 ${h5.status}  ${(await h5.text()).slice(0, 120)}`);
  const page = await fetch(`${BASE}/h5/submit/${token}`);
  const pageHtml = await page.text();
  console.log(`H5 落地页   ${page.status}  ${pageHtml.length} 字节`);
}
