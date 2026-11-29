import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { run, get, closeDb } from './db/index.js';
import { config } from './config.js';
import { hashPassword } from './services/auth.js';
import { addDays, now } from './util/time.js';

const ts = () => now();

async function addUser({ role, name, email, phone = null, studentNo = null, password, status = 'active' }) {
  const stamp = ts();
  const res = await run(
    `INSERT INTO users (role, name, email, phone, student_no, password_hash, status, reject_reason, wechat_openid,
      failed_attempts, locked_until, last_login_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [role, name, email, phone, studentNo, await hashPassword(password), status, null, null, 0, null, stamp, stamp, stamp],
  );
  return res.insertId;
}

async function addDemoFile(ownerId, filename, content, kind = 'file', mime = 'text/plain') {
  const buf = Buffer.from(content, 'utf8');
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const ext = path.extname(filename) || '.txt';
  const stored = `${sha}${ext}`;
  const target = path.join(config.storage.filesDir, stored);
  if (!fs.existsSync(target)) fs.writeFileSync(target, buf);
  const res = await run(
    `INSERT INTO files (owner_id, original_name, stored_name, mime, size, sha256, kind, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [ownerId, filename, stored, mime, buf.length, sha, kind, 'web', ts()],
  );
  return res.insertId;
}

export async function seedDatabase({ force = false } = {}) {
  const existing = await get('SELECT COUNT(*) AS n FROM users');
  if (Number(existing?.n || 0) > 0 && !force) return { skipped: true };

  /* ---------------------------------- 账号 ---------------------------------- */
  const adminId = await addUser({ role: 'admin', name: '系统管理员', email: 'admin@hw.local', phone: '13800000000', password: 'Admin@123456' });
  const teacherZhang = await addUser({ role: 'teacher', name: '张启明', email: 'zhang@hw.local', phone: '13800000001', password: 'Teacher@123' });
  const teacherLi = await addUser({ role: 'teacher', name: '李慧', email: 'li@hw.local', phone: '13800000002', password: 'Teacher@123' });

  const studentSeeds = [
    ['王小明', '2023001', '男'],
    ['李静怡', '2023002', '女'],
    ['赵子豪', '2023003', '男'],
    ['陈雨欣', '2023004', '女'],
    ['刘宇航', '2023005', '男'],
    ['孙梦琪', '2023006', '女'],
    ['周文博', '2023007', '男'],
    ['吴佳怡', '2023008', '女'],
  ];
  const students = [];
  for (const [name, no] of studentSeeds) {
    const id = await addUser({
      role: 'student',
      name,
      email: `stu${no}@hw.local`,
      phone: `1390000${no.slice(-4)}`,
      studentNo: no,
      password: 'Student@123',
    });
    students.push({ id, name, no });
  }

  /* 待审核账号，用于演示审核流程 */
  await addUser({ role: 'student', name: '郑新同学', email: 'newbie@hw.local', phone: '13700000001', studentNo: '2023099', password: 'Student@123', status: 'pending' });

  /* ---------------------------------- 课程 ---------------------------------- */
  const courseNet = (
    await run('INSERT INTO courses (code, name, subject, term, archived, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
      'CS201',
      '计算机网络',
      '计算机',
      '2025-2026 秋',
      0,
      adminId,
      ts(),
      ts(),
    ])
  ).insertId;
  const courseDs = (
    await run('INSERT INTO courses (code, name, subject, term, archived, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
      'CS202',
      '数据结构与算法',
      '计算机',
      '2025-2026 秋',
      0,
      adminId,
      ts(),
      ts(),
    ])
  ).insertId;

  await run('INSERT INTO course_teachers (course_id, teacher_id, created_at) VALUES (?, ?, ?)', [courseNet, teacherZhang, ts()]);
  await run('INSERT INTO course_teachers (course_id, teacher_id, created_at) VALUES (?, ?, ?)', [courseDs, teacherLi, ts()]);

  const class2101 = (await run('INSERT INTO classes (course_id, name, created_at) VALUES (?, ?, ?)', [courseNet, '计科2101', ts()])).insertId;
  const class2102 = (await run('INSERT INTO classes (course_id, name, created_at) VALUES (?, ?, ?)', [courseNet, '计科2102', ts()])).insertId;
  const dsClass = (await run('INSERT INTO classes (course_id, name, created_at) VALUES (?, ?, ?)', [courseDs, '计科2101', ts()])).insertId;

  for (let i = 0; i < students.length; i += 1) {
    const cls = i < 4 ? class2101 : class2102;
    await run('INSERT INTO class_members (class_id, student_id, created_at) VALUES (?, ?, ?)', [cls, students[i].id, ts()]);
    if (i < 4) {
      await run('INSERT INTO class_members (class_id, student_id, created_at) VALUES (?, ?, ?)', [dsClass, students[i].id, ts()]);
    }
  }

  /* ---------------------------------- 任务 ---------------------------------- */
  const mkTask = async (row) => {
    const res = await run(
      `INSERT INTO tasks (course_id, class_id, teacher_id, title, description, allowed_types, max_size_mb, deadline,
        note_required, allow_late, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.courseId,
        row.classId || null,
        row.teacherId,
        row.title,
        row.description,
        row.allowedTypes,
        row.maxSizeMB,
        row.deadline,
        row.noteRequired ? 1 : 0,
        row.allowLate ? 1 : 0,
        'open',
        ts(),
        ts(),
      ],
    );
    return res.insertId;
  };

  const task1 = await mkTask({
    courseId: courseNet,
    teacherId: teacherZhang,
    title: '实验一：TCP 三次握手抓包分析',
    description: '用 Wireshark 抓取一次完整 TCP 连接，截图并写 300 字分析报告。可提交 PDF 或图片。',
    allowedTypes: 'file,image',
    maxSizeMB: 50,
    deadline: addDays(5),
    noteRequired: false,
  });
  const task2 = await mkTask({
    courseId: courseNet,
    teacherId: teacherZhang,
    title: '第二章作业：HTTP 报文结构',
    description: '手写或整理 HTTP 请求/响应报文各一个，说明各字段含义。截止后不再接收（除非老师开启补交）。',
    allowedTypes: 'file,image',
    maxSizeMB: 50,
    deadline: addDays(-1),
    noteRequired: true,
  });
  const task3 = await mkTask({
    courseId: courseDs,
    teacherId: teacherLi,
    title: '链表实现与测试',
    description: '用任意语言实现单链表增删查，提交源码压缩包 + 运行截图。',
    allowedTypes: 'file,image',
    maxSizeMB: 100,
    deadline: addDays(7),
    noteRequired: false,
    allowLate: true,
  });

  /* --------------------------------- 示例提交 -------------------------------- */
  const submitDemo = async (taskId, student, { note, fileContent, status, daysAgo }) => {
    const submittedAt = now(-daysAgo * 86400000);
    const sub = await run(
      `INSERT INTO submissions (task_id, student_id, status, current_version, is_late, submitted_at, viewed_at,
        returned_at, graded_at, grade, comment, return_reason, is_featured, featured_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        taskId,
        student.id,
        status,
        1,
        0,
        submittedAt,
        status === 'viewed' || status === 'graded' ? submittedAt : null,
        status === 'returned' ? submittedAt : null,
        status === 'graded' ? submittedAt : null,
        status === 'graded' ? '95' : null,
        status === 'graded' ? '分析到位，截图清晰。' : null,
        status === 'returned' ? '缺少抓包截图，请补充后重新提交。' : null,
        0,
        null,
        submittedAt,
      ],
    );
    const version = await run('INSERT INTO submission_versions (submission_id, version_no, note, is_late, source, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      sub.insertId,
      1,
      note,
      0,
      'web',
      '127.0.0.1',
      submittedAt,
    ]);
    const fileId = await addDemoFile(student.id, `${student.no}-作业说明.txt`, fileContent);
    await run('INSERT INTO submission_files (version_id, file_id, sort) VALUES (?, ?, ?)', [version.insertId, fileId, 0]);
    return sub.insertId;
  };

  await submitDemo(task1, students[0], {
    note: '实验一报告，包含三次握手截图。',
    fileContent: `学号：${students[0].no}\n姓名：${students[0].name}\n\n这是演示用的提交文本文件。\n`,
    status: 'graded',
    daysAgo: 2,
  });
  await submitDemo(task1, students[1], {
    note: '已上传 Wireshark 截图与分析。',
    fileContent: `学号：${students[1].no}\n姓名：${students[1].name}\n\n演示提交文件。\n`,
    status: 'submitted',
    daysAgo: 1,
  });
  await submitDemo(task2, students[2], {
    note: '第二章作业，请老师批阅。',
    fileContent: `学号：${students[2].no}\n姓名：${students[2].name}\n\nHTTP 报文分析。\n`,
    status: 'returned',
    daysAgo: 3,
  });
  await submitDemo(task3, students[0], {
    note: '链表实现源码。',
    fileContent: `学号：${students[0].no}\n姓名：${students[0].name}\n\n链表源码说明。\n`,
    status: 'viewed',
    daysAgo: 1,
  });

  /* 优秀展示 */
  const featured = await get('SELECT id FROM submissions WHERE task_id = ? AND student_id = ?', [task1, students[0].id]);
  if (featured) {
    await run('UPDATE submissions SET is_featured = ?, featured_at = ? WHERE id = ?', [1, ts(), featured.id]);
  }

  /* ---------------------------------- 通知 ---------------------------------- */
  const notifyRows = [
    [students[0].id, 'task_created', '新作业：实验一 · TCP 三次握手抓包分析', '截止时间 5 天后', `/student/tasks/${task1}`],
    [students[1].id, 'submission_graded', '作业已批改：实验一', '得分 95', `/student/tasks/${task1}`],
    [teacherZhang, 'submission_new', '新提交：王小明 · 实验一', null, `/teacher/tasks/${task1}`],
    [students[2].id, 'submission_returned', '作业被打回：第二章作业', '缺少抓包截图，请补充后重新提交。', `/student/tasks/${task2}`],
  ];
  for (const [uid, type, title, body, link] of notifyRows) {
    await run('INSERT INTO notifications (user_id, type, title, body, link, read_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      uid,
      type,
      title,
      body,
      link,
      null,
      ts(),
    ]);
  }

  return { skipped: false, adminId, teacherZhang, teacherLi, students: students.length };
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const result = await seedDatabase({ force: process.argv.includes('--force') });
  console.log(result.skipped ? '[seed] 已有数据，跳过（如需重建请加 --force）' : '[seed] 演示数据写入完成');
  console.log('  管理员  admin@hw.local / Admin@123456');
  console.log('  老师    zhang@hw.local / Teacher@123');
  console.log('  学生    stu2023001@hw.local / Student@123');
  await closeDb();
}
