/**
 * 接口自测脚本：用 JWT 直接构造各角色身份，覆盖主要业务链路
 * 运行：node scripts/smoke.mjs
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
const BASE = `http://127.0.0.1:${env.PORT || 4000}`;
const SECRET = env.JWT_SECRET;

let pass = 0;
let fail = 0;
const failures = [];

function check(name, ok, extra = '') {
  if (ok) {
    pass += 1;
    console.log(`  ✓ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`  ✗ ${name} ${extra}`);
  }
}

async function req(method, url, { body, token, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}/api${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const type = res.headers.get('content-type') || '';
  let data = null;
  if (type.includes('application/json')) data = await res.json().catch(() => null);
  else if (type.includes('text/') || type.includes('csv')) data = await res.text();
  else data = Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
}

const tokenFor = (id, role) => jwt.sign({ uid: id, role }, SECRET, { expiresIn: '1h' });

async function main() {
  console.log('\n== 健康检查 ==');
  const health = await req('GET', '/health');
  check('GET /health', health.status === 200 && health.data.ok === true);

  // 从公开接口拿到演示账号 id：用管理员接口查询
  const adminToken = tokenFor(1, 'admin');
  const me = await req('GET', '/auth/me', { token: adminToken });
  check('管理员 /auth/me', me.status === 200 && me.data.user?.role === 'admin', JSON.stringify(me.data));

  const users = await req('GET', '/admin/users', { token: adminToken });
  const teacher = users.data.users.find((u) => u.role === 'teacher');
  const students = users.data.users.filter((u) => u.role === 'student' && u.status === 'active');
  check('管理员读取用户列表', users.status === 200 && teacher && students.length >= 4, `teacher=${!!teacher} students=${students.length}`);

  const teacherToken = tokenFor(teacher.id, 'teacher');
  const student = students[0];
  const studentToken = tokenFor(student.id, 'student');

  console.log('\n== 管理员 ==');
  const overview = await req('GET', '/admin/overview?days=14', { token: adminToken });
  check('数据看板', overview.status === 200 && overview.data.counts?.students >= 4, JSON.stringify(overview.data.counts || {}));
  check('看板按天统计', Array.isArray(overview.data.daily) && overview.data.daily.length === 14);

  const pending = users.data.users.filter((u) => u.status === 'pending');
  if (pending.length) {
    const approve = await req('POST', `/admin/users/${pending[0].id}/approve`, { token: adminToken, body: {} });
    check('审核通过待审账号', approve.status === 200);
  }

  const courses = await req('GET', '/admin/courses', { token: adminToken });
  check('课程列表', courses.status === 200 && courses.data.courses.length >= 2, String(courses.data.courses?.length));

  const newCourse = await req('POST', '/admin/courses', {
    token: adminToken,
    body: { code: `TEST${Date.now() % 10000}`, name: '自测课程', subject: '测试', term: '2025-2026 秋' },
  });
  check('新建课程', newCourse.status === 201 && newCourse.data.id > 0);
  const courseId = newCourse.data.id;
  const assign = await req('POST', `/admin/courses/${courseId}/teachers`, { token: adminToken, body: { teacherId: teacher.id } });
  check('分配老师到课程', assign.status === 200);
  const addClass = await req('POST', `/admin/courses/${courseId}/classes`, { token: adminToken, body: { name: '自测班' } });
  check('新建班级', addClass.status === 201);
  const enroll = await req('POST', `/admin/courses/${courseId}/enroll`, {
    token: adminToken,
    body: { studentId: student.id, classId: addClass.data.id },
  });
  check('学生加入班级', enroll.status === 200);
  const second = students[1];
  const enroll2 = await req('POST', `/admin/courses/${courseId}/enroll`, {
    token: adminToken,
    body: { studentId: second.id, classId: addClass.data.id },
  });
  check('第二名同学加入班级', enroll2.status === 200);

  const loginLogs = await req('GET', '/admin/logs/login', { token: adminToken });
  check('登录日志', loginLogs.status === 200 && Array.isArray(loginLogs.data.logs));
  const csv = await req('GET', '/admin/logs/login.csv', { token: adminToken });
  check('登录日志导出 CSV', csv.status === 200 && String(csv.data).includes('时间'));

  console.log('\n== 老师端 ==');
  const tCourses = await req('GET', '/teacher/courses', { token: teacherToken });
  check('老师课程列表', tCourses.status === 200 && tCourses.data.courses.length >= 2);
  const tStats = await req('GET', '/teacher/stats', { token: teacherToken });
  check('老师统计', tStats.status === 200 && typeof tStats.data.submissions === 'number');

  const createTask = await req('POST', '/teacher/tasks', {
    token: teacherToken,
    body: {
      courseId,
      classId: addClass.data.id,
      title: '自测任务：提交一个文件',
      description: '自测脚本创建的任务',
      allowedTypes: ['file', 'image'],
      maxSizeMB: 10,
      deadline: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 16).replace('T', ' '),
      noteRequired: false,
      allowLate: true,
    },
  });
  check('创建任务', createTask.status === 201, JSON.stringify(createTask.data));
  const taskId = createTask.data?.task?.id;

  const taskDetail = await req('GET', `/teacher/tasks/${taskId}`, { token: teacherToken });
  check('任务详情（含应交名单）', taskDetail.status === 200 && taskDetail.data.progress.expected === 2, JSON.stringify(taskDetail.data.progress));
  check('未交名单', Array.isArray(taskDetail.data.missing) && taskDetail.data.missing.length === 2);

  const qr = await req('POST', `/teacher/tasks/${taskId}/qr`, { token: teacherToken, body: { ttlMinutes: 60 } });
  check('生成二维码令牌', qr.status === 201 && qr.data.token?.length === 40 && qr.data.image?.startsWith('data:image/png'));
  const qrPng = await req('GET', `/teacher/tasks/${taskId}/qr-image?token=${qr.data.token}`, { token: teacherToken });
  check('二维码 PNG', qrPng.status === 200 && qrPng.data.length > 500);

  console.log('\n== 学生端提交 ==');
  const sTask = await req('GET', `/student/tasks/${taskId}`, { token: studentToken });
  check('学生可见任务', sTask.status === 200 && sTask.data.permission.allowed === true);

  const uploadInit = await req('POST', '/uploads/init', {
    token: studentToken,
    body: { name: '作业.txt', size: 26, mime: 'text/plain', taskId },
  });
  check('上传初始化', uploadInit.status === 201 && uploadInit.data.uploadId, JSON.stringify(uploadInit.data));
  const content = Buffer.from('自测提交内容 hello smoke test', 'utf8');
  const chunk = await req('PUT', `/uploads/${uploadInit.data.uploadId}/chunk/0`, {
    token: studentToken,
    body: content,
    raw: true,
  });
  check('上传分片', chunk.status === 200 && chunk.data.received === 1, JSON.stringify(chunk.data));
  const complete = await req('POST', `/uploads/${uploadInit.data.uploadId}/complete`, { token: studentToken, body: {} });
  check('合并分片并入库', complete.status === 200 && complete.data.file?.id > 0, JSON.stringify(complete.data));

  const submit1 = await req('POST', `/student/tasks/${taskId}/submit`, {
    token: studentToken,
    body: { files: [complete.data.file.id], note: '第一次提交' },
  });
  check('学生提交 v1', submit1.status === 201 && submit1.data.version === 1, JSON.stringify(submit1.data));

  const submit2 = await req('POST', `/student/tasks/${taskId}/submit`, {
    token: studentToken,
    body: { files: [complete.data.file.id], note: '第二次提交' },
  });
  check('重复提交生成 v2（幂等为版本更新）', submit2.status === 201 && submit2.data.version === 2, JSON.stringify(submit2.data));

  const subDetail = await req('GET', `/student/submissions`, { token: studentToken });
  check('我的提交列表', subDetail.status === 200 && subDetail.data.submissions.some((s) => s.task_id === taskId));

  console.log('\n== 老师查阅与批改 ==');
  const afterSubmit = await req('GET', `/teacher/tasks/${taskId}`, { token: teacherToken });
  check('收到提交后进度更新', afterSubmit.data.progress.submitted === 1 && afterSubmit.data.progress.expected === 2, JSON.stringify(afterSubmit.data.progress));
  const submissionId = afterSubmit.data.submissions[0].id;

  const view = await req('POST', `/teacher/submissions/${submissionId}/view`, { token: teacherToken, body: {} });
  check('标记已阅', view.status === 200);
  const viewed = await req('GET', `/student/tasks/${taskId}`, { token: studentToken });
  check('学生端状态变为已阅', viewed.data.submission.status === 'viewed', viewed.data.submission.status);

  const locked = await req('POST', `/student/tasks/${taskId}/submit`, {
    token: studentToken,
    body: { files: [complete.data.file.id], note: '已阅后尝试修改' },
  });
  check('已阅后学生不能修改', locked.status === 409, `status=${locked.status}`);

  const returnRes = await req('POST', `/teacher/submissions/${submissionId}/return`, {
    token: teacherToken,
    body: { reason: '缺少实验截图，请补充' },
  });
  check('打回作业', returnRes.status === 200);
  const unlocked = await req('GET', `/student/tasks/${taskId}`, { token: studentToken });
  check('打回后学生可重新提交', unlocked.data.permission.allowed === true && unlocked.data.submission.status === 'returned');

  const submit3 = await req('POST', `/student/tasks/${taskId}/submit`, {
    token: studentToken,
    body: { files: [complete.data.file.id], note: '补充后重交' },
  });
  check('打回后重交生成 v3', submit3.status === 201 && submit3.data.version === 3);

  const grade = await req('POST', `/teacher/submissions/${submissionId}/grade`, {
    token: teacherToken,
    body: { grade: '92', comment: '很好' },
  });
  check('批改打分', grade.status === 200);
  const feature = await req('POST', `/teacher/submissions/${submissionId}/feature`, { token: teacherToken, body: { featured: true } });
  check('设为优秀展示', feature.status === 200);

  const cDetail = await req('GET', `/student/courses/${courseId}`, { token: studentToken });
  check('优秀展示区可见', cDetail.data.featured.length === 1);

  const zip = await req('GET', `/teacher/tasks/${taskId}/export`, { token: teacherToken });
  check('批量打包下载 zip', zip.status === 200 && zip.data.length > 200, `bytes=${zip.data.length}`);

  console.log('\n== H5 扫码链路 ==');
  const h5Info = await req('GET', `/h5/${qr.data.token}`);
  check('H5 任务信息（免登录）', h5Info.status === 200 && h5Info.data.task?.id === taskId);

  const badVerify = await req('POST', `/h5/${qr.data.token}/verify`, { body: { studentNo: '0000000', name: '不存在' } });
  check('H5 错误身份被拒绝', badVerify.status === 403, `status=${badVerify.status}`);

  const verify = await req('POST', `/h5/${qr.data.token}/verify`, { body: { studentNo: second.student_no, name: second.name } });
  check('H5 学号+姓名校验通过', verify.status === 200 && verify.data.ticket, JSON.stringify(verify.data).slice(0, 120));
  const ticket = verify.data.ticket;

  const h5Init = await req('POST', '/uploads/init', { body: { name: 'h5.txt', size: 10, mime: 'text/plain', taskId } });
  check('H5 无票据上传被拒', h5Init.status === 401, `status=${h5Init.status}`);

  const h5Upload = await fetch(`${BASE}/api/uploads/init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-h5-ticket': ticket },
    body: JSON.stringify({ name: 'h5.txt', size: 10, mime: 'text/plain', taskId }),
  });
  const h5UploadData = await h5Upload.json();
  check('H5 凭票据上传初始化', h5Upload.status === 201 && h5UploadData.uploadId, JSON.stringify(h5UploadData));

  const h5Chunk = await fetch(`${BASE}/api/uploads/${h5UploadData.uploadId}/chunk/0`, {
    method: 'PUT',
    headers: { 'x-h5-ticket': ticket, 'Content-Type': 'application/octet-stream' },
    body: Buffer.from('h5 hello!!', 'utf8'),
  });
  check('H5 分片上传', h5Chunk.status === 200);
  const h5Done = await fetch(`${BASE}/api/uploads/${h5UploadData.uploadId}/complete`, {
    method: 'POST',
    headers: { 'x-h5-ticket': ticket, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  const h5DoneData = await h5Done.json();
  check('H5 合并入库', h5Done.status === 200 && h5DoneData.file?.id, JSON.stringify(h5DoneData));

  const h5Submit = await req('POST', `/h5/${qr.data.token}/submit`, {
    body: { ticket, files: [h5DoneData.file.id], note: '扫码提交' },
  });
  check('H5 提交成功', h5Submit.status === 201 && h5Submit.data.ok === true, JSON.stringify(h5Submit.data));

  const tokenUsed = await req('GET', `/teacher/tasks/${taskId}`, { token: teacherToken });
  check('二维码使用次数 +1', Number(tokenUsed.data.tokens[0].used_count) === 1, String(tokenUsed.data.tokens[0]?.used_count));
  check('H5 提交计入进度', tokenUsed.data.progress.submitted === 2, JSON.stringify(tokenUsed.data.progress));

  const revoke = await req('POST', `/teacher/tokens/${qr.data.id}/revoke`, { token: teacherToken, body: {} });
  check('作废二维码', revoke.status === 200);
  const afterRevoke = await req('GET', `/h5/${qr.data.token}`);
  check('作废后二维码失效', afterRevoke.status === 403, `status=${afterRevoke.status}`);

  console.log('\n== 权限边界 ==');
  const studentToAdmin = await req('GET', '/admin/users', { token: studentToken });
  check('学生访问管理员接口被拒', studentToAdmin.status === 403, `status=${studentToAdmin.status}`);
  const studentToTeacher = await req('GET', '/teacher/tasks', { token: studentToken });
  check('学生访问教师接口被拒', studentToTeacher.status === 403);
  const noToken = await req('GET', '/student/courses');
  check('未登录访问被拒', noToken.status === 401);

  const otherStudent = students[2];
  if (otherStudent) {
    const otherToken = tokenFor(otherStudent.id, 'student');
    const otherView = await req('GET', `/student/tasks/${taskId}`, { token: otherToken });
    check('非本班学生看不到任务', otherView.status === 404, `status=${otherView.status}`);
    const otherFile = await req('GET', `/files/${complete.data.file.id}`, { token: otherToken });
    check('他人文件不可下载', otherFile.status === 403, `status=${otherFile.status}`);
  }

  console.log('\n== 私信 ==');
  const conv = await req('POST', '/messages/conversations', { token: studentToken, body: { peerId: teacher.id } });
  check('学生发起与老师的会话', conv.status === 201 && conv.data.id);
  const send = await req('POST', '/messages', { token: studentToken, body: { toUserId: teacher.id, body: '老师，我想说明一下情况', files: [] } });
  check('学生发送私信', send.status === 201);
  const teacherConvs = await req('GET', '/messages/conversations', { token: teacherToken });
  check('老师收到会话', teacherConvs.data.conversations.some((c) => c.id === conv.data.id));
  const convDetail = await req('GET', `/messages/${conv.data.id}`, { token: teacherToken });
  check('老师读取消息内容', convDetail.data.messages.length >= 1);

  console.log('\n== 通知 ==');
  const notices = await req('GET', '/notifications', { token: studentToken });
  check('学生收到通知', notices.status === 200 && notices.data.notifications.length > 0);
  const readAll = await req('POST', '/notifications/read', { token: studentToken, body: {} });
  check('全部标为已读', readAll.status === 200 && readAll.data.unread === 0);

  console.log(`\n===== 结果：通过 ${pass} 项，失败 ${fail} 项 =====`);
  if (fail) {
    console.log('失败项：', failures.join('、'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('自测脚本异常：', err);
  process.exitCode = 1;
});
