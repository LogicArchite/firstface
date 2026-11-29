/**
 * 通过公网地址完整走一遍「扫码提交」：身份确认 → 分片上传 → 合并 → 提交
 * 用法：set BASE_URL=https://xxx.trycloudflare.com&& node scripts/check-upload-public.mjs <token> <studentNo> <name>
 */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const [token, studentNo, name] = process.argv.slice(2);
if (!token || !studentNo || !name) {
  console.log('用法: node scripts/check-upload-public.mjs <token> <studentNo> <name>');
  process.exit(1);
}

const json = async (res) => {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 200) };
  }
};

// 1) 身份确认
const verifyRes = await fetch(`${BASE}/api/h5/${token}/verify`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ studentNo, name }),
});
const verify = await json(verifyRes);
console.log(`身份确认    ${verifyRes.status}  ${verify.ok ? verify.student.name + ' / ' + verify.student.className : JSON.stringify(verify)}`);
if (!verify.ticket) process.exit(1);
const ticket = verify.ticket;
const taskId = verify.task.id;

// 2) 初始化上传
const content = Buffer.from(`公网上传测试 ${new Date().toISOString()}\n`, 'utf8');
const initRes = await fetch(`${BASE}/api/uploads/init`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-h5-ticket': ticket },
  body: JSON.stringify({ name: '公网测试.txt', size: content.length, mime: 'text/plain', taskId }),
});
const init = await json(initRes);
console.log(`上传初始化  ${initRes.status}  ${init.instant ? '秒传' : init.uploadId}`);
if (!init.uploadId) process.exit(1);

// 3) 分片
const putRes = await fetch(`${BASE}/api/uploads/${init.uploadId}/chunk/0`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/octet-stream', 'x-h5-ticket': ticket },
  body: content,
});
console.log(`上传分片    ${putRes.status}  ${JSON.stringify(await json(putRes))}`);

// 4) 合并
const doneRes = await fetch(`${BASE}/api/uploads/${init.uploadId}/complete`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-h5-ticket': ticket },
  body: JSON.stringify({}),
});
const done = await json(doneRes);
console.log(`合并入库    ${doneRes.status}  fileId=${done.file?.id} ${done.file?.kind} ${done.file?.size}B`);
if (!done.file?.id) process.exit(1);

// 5) 提交
const submitRes = await fetch(`${BASE}/api/h5/${token}/submit`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ticket, files: [done.file.id], note: '通过公网地址完成的一次真实提交' }),
});
const submit = await json(submitRes);
console.log(`提交作业    ${submitRes.status}  ${submit.message || JSON.stringify(submit)}`);

// 6) 回查状态
const statusRes = await fetch(`${BASE}/api/h5/${token}/status`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ticket }),
});
const status = await json(statusRes);
console.log(`提交状态    ${statusRes.status}  ${JSON.stringify(status.submission)}`);
