import express from 'express';
import { all, get, run, likeTerm } from '../db/index.js';
import { h, bad, conflict, notFound, forbidden } from '../util/errors.js';
import { str, email as vEmail, phone as vPhone, password as vPassword, oneOf, int } from '../util/validate.js';
import { authenticate, requireRole, clientIp } from '../middleware/auth.js';
import { audit, notify } from '../services/logs.js';
import { now, lastDays, addDays } from '../util/time.js';
import { publicUser } from './auth.js';
import { hashPassword } from '../services/auth.js';
import { courseRoster, findOrCreateConversation } from '../services/access.js';

export const adminRouter = express.Router();
adminRouter.use(authenticate, requireRole('admin'));

/* --------------------------------- 看板 --------------------------------- */

adminRouter.get(
  '/overview',
  h(async (req, res) => {
    const days = int(req.query.days, { field: '统计天数', min: 7, max: 90, fallback: 14 });
    const since = `${lastDays(days)[0]} 00:00:00`;

    const users = await all('SELECT role, status, created_at FROM users');
    const active = users.filter((u) => u.status === 'active');
    const counts = {
      students: active.filter((u) => u.role === 'student').length,
      teachers: active.filter((u) => u.role === 'teacher').length,
      admins: users.filter((u) => u.role === 'admin').length,
      pending: users.filter((u) => u.status === 'pending').length,
      disabled: users.filter((u) => u.status === 'disabled').length,
      total: users.length,
    };

    const courses = await get('SELECT COUNT(*) AS total, SUM(CASE WHEN archived = 1 THEN 1 ELSE 0 END) AS archived FROM courses');
    const tasks = await get(
      `SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_tasks
       FROM tasks`,
    );
    const subs = await get(
      `SELECT COUNT(*) AS total,
        SUM(CASE WHEN is_late = 1 THEN 0 ELSE 1 END) AS on_time,
        SUM(CASE WHEN status = 'graded' THEN 1 ELSE 0 END) AS graded,
        SUM(CASE WHEN status = 'returned' THEN 1 ELSE 0 END) AS returned,
        SUM(CASE WHEN is_featured = 1 THEN 1 ELSE 0 END) AS featured
       FROM submissions`,
    );
    const totalSubs = Number(subs?.total || 0);
    const onTime = Number(subs?.on_time || 0);

    // 按天统计（数据库方言无关：取回后在内存分组）
    const subRows = await all('SELECT submitted_at, is_late FROM submissions WHERE submitted_at >= ?', [since]);
    const userRows = await all('SELECT created_at FROM users WHERE created_at >= ?', [since]);
    const daysArr = lastDays(days);
    const daily = daysArr.map((d) => ({ date: d, submissions: 0, late: 0, users: 0 }));
    const idx = new Map(daily.map((d, i) => [d.date, i]));
    for (const row of subRows) {
      const key = String(row.submitted_at).slice(0, 10);
      const i = idx.get(key);
      if (i !== undefined) {
        daily[i].submissions += 1;
        if (Number(row.is_late) === 1) daily[i].late += 1;
      }
    }
    for (const row of userRows) {
      const i = idx.get(String(row.created_at).slice(0, 10));
      if (i !== undefined) daily[i].users += 1;
    }

    const statusRows = await all('SELECT status, COUNT(*) AS n FROM submissions GROUP BY status');
    const statusDist = ['submitted', 'viewed', 'returned', 'graded'].map((code) => ({
      code,
      count: Number(statusRows.find((s) => s.status === code)?.n || 0),
    }));

    const activeUsers = await all(
      'SELECT COUNT(DISTINCT user_id) AS n FROM login_logs WHERE success = 1 AND created_at >= ?',
      [since],
    );

    const recentLogins = await all(
      `SELECT l.*, u.name AS user_name, u.role AS user_role
       FROM login_logs l LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.id DESC`,
      [],
    );

    res.json({
      counts,
      courses: { total: Number(courses?.total || 0), archived: Number(courses?.archived || 0) },
      tasks: { total: Number(tasks?.total || 0), open: Number(tasks?.open_tasks || 0) },
      submissions: {
        total: totalSubs,
        onTimeRate: totalSubs ? Math.round((onTime / totalSubs) * 100) : 0,
        graded: Number(subs?.graded || 0),
        returned: Number(subs?.returned || 0),
        featured: Number(subs?.featured || 0),
      },
      activeUsers: Number(activeUsers?.n || 0),
      daily,
      statusDist,
      recentLogins: recentLogins.slice(0, 12),
      days,
    });
  }),
);

/* -------------------------------- 用户管理 -------------------------------- */

adminRouter.get(
  '/users',
  h(async (req, res) => {
    const role = req.query.role ? oneOf(req.query.role, ['admin', 'teacher', 'student'], { field: '角色' }) : null;
    const status = req.query.status ? oneOf(req.query.status, ['pending', 'active', 'disabled', 'rejected'], { field: '状态' }) : null;
    const q = String(req.query.q || '').trim();
    const clauses = [];
    const params = [];
    if (role) {
      clauses.push('u.role = ?');
      params.push(role);
    }
    if (status) {
      clauses.push('u.status = ?');
      params.push(status);
    }
    if (q) {
      clauses.push('(u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.student_no LIKE ?)');
      const term = likeTerm(q);
      params.push(term, term, term, term);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await all(
      `SELECT u.*,
        (SELECT COUNT(*) FROM submissions s WHERE s.student_id = u.id) AS submission_count,
        (SELECT COUNT(*) FROM course_teachers ct WHERE ct.teacher_id = u.id) AS course_count
       FROM users u ${where}
       ORDER BY CASE WHEN u.status = 'pending' THEN 0 ELSE 1 END, u.id DESC`,
      params,
    );
    res.json({ users: rows.map(publicUser) });
  }),
);

adminRouter.post(
  '/users',
  h(async (req, res) => {
    const role = oneOf(req.body.role, ['teacher', 'student', 'admin'], { field: '角色' });
    const name = str(req.body.name, { field: '姓名', min: 2, max: 32 });
    const mail = vEmail(req.body.email, { required: false });
    const tel = vPhone(req.body.phone, { required: false });
    if (!mail && !tel) throw bad('邮箱和手机号至少填写一项');
    const studentNo = role === 'student' ? str(req.body.studentNo, { field: '学号', min: 2, max: 32 }) : null;
    const pwd = req.body.password ? vPassword(req.body.password) : 'Hw@123456';
    if (mail && (await get('SELECT id FROM users WHERE email = ?', [mail]))) throw conflict('邮箱已存在');
    if (tel && (await get('SELECT id FROM users WHERE phone = ?', [tel]))) throw conflict('手机号已存在');
    if (studentNo && (await get('SELECT id FROM users WHERE student_no = ?', [studentNo]))) throw conflict('学号已存在');

    const ts = now();
    const result = await run(
      `INSERT INTO users (role, name, email, phone, student_no, password_hash, status, reject_reason, wechat_openid,
        failed_attempts, locked_until, last_login_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [role, name, mail, tel, studentNo, await hashPassword(pwd), 'active', null, null, 0, null, null, ts, ts],
    );
    await audit(req.user, 'user.create', { targetType: 'user', targetId: result.insertId, detail: { role, name }, ip: clientIp(req) });
    res.status(201).json({ id: result.insertId, initialPassword: pwd });
  }),
);

adminRouter.patch(
  '/users/:id',
  h(async (req, res) => {
    const id = int(req.params.id, { field: '用户' });
    const target = await get('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) throw notFound('用户不存在');

    const sets = [];
    const params = [];
    if (req.body.name !== undefined) {
      sets.push('name = ?');
      params.push(str(req.body.name, { field: '姓名', min: 2, max: 32 }));
    }
    if (req.body.email !== undefined) {
      const mail = vEmail(req.body.email, { required: false });
      if (mail) {
        const dup = await get('SELECT id FROM users WHERE email = ? AND id <> ?', [mail, id]);
        if (dup) throw conflict('邮箱已被其他账号使用');
      }
      sets.push('email = ?');
      params.push(mail);
    }
    if (req.body.phone !== undefined) {
      const tel = vPhone(req.body.phone, { required: false });
      if (tel) {
        const dup = await get('SELECT id FROM users WHERE phone = ? AND id <> ?', [tel, id]);
        if (dup) throw conflict('手机号已被其他账号使用');
      }
      sets.push('phone = ?');
      params.push(tel);
    }
    if (req.body.studentNo !== undefined) {
      const sno = req.body.studentNo ? str(req.body.studentNo, { field: '学号', max: 32 }) : null;
      if (sno) {
        const dup = await get('SELECT id FROM users WHERE student_no = ? AND id <> ?', [sno, id]);
        if (dup) throw conflict('学号已被其他账号使用');
      }
      sets.push('student_no = ?');
      params.push(sno);
    }
    if (req.body.status !== undefined) {
      const status = oneOf(req.body.status, ['pending', 'active', 'disabled', 'rejected'], { field: '状态' });
      if (target.role === 'admin' && status !== 'active') throw forbidden('不能停用管理员账号');
      sets.push('status = ?');
      params.push(status);
      if (status === 'active') {
        sets.push('reject_reason = ?');
        params.push(null);
      }
    }
    if (req.body.resetPassword) {
      const pwd = req.body.resetPassword === true ? 'Hw@123456' : vPassword(req.body.resetPassword);
      sets.push('password_hash = ?');
      params.push(await hashPassword(pwd));
      sets.push('failed_attempts = ?');
      params.push(0);
      sets.push('locked_until = ?');
      params.push(null);
    }
    if (req.body.unbindWechat) {
      sets.push('wechat_openid = ?');
      params.push(null);
    }
    if (!sets.length) throw bad('没有需要更新的内容');
    sets.push('updated_at = ?');
    params.push(now());
    params.push(id);
    await run(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params);
    await audit(req.user, 'user.update', { targetType: 'user', targetId: id, detail: Object.keys(req.body), ip: clientIp(req) });
    const fresh = await get('SELECT * FROM users WHERE id = ?', [id]);
    res.json({ user: publicUser(fresh) });
  }),
);

adminRouter.post(
  '/users/:id/approve',
  h(async (req, res) => {
    const id = int(req.params.id, { field: '用户' });
    const target = await get('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) throw notFound('用户不存在');
    await run('UPDATE users SET status = ?, reject_reason = NULL, updated_at = ? WHERE id = ?', ['active', now(), id]);
    await notify(id, {
      type: 'account_approved',
      title: '账号审核已通过',
      body: '你现在可以登录作业提交系统了。',
      link: '/login',
    });
    await audit(req.user, 'user.approve', { targetType: 'user', targetId: id, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

adminRouter.post(
  '/users/:id/reject',
  h(async (req, res) => {
    const id = int(req.params.id, { field: '用户' });
    const reason = str(req.body.reason, { field: '驳回原因', min: 2, max: 200 });
    const target = await get('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) throw notFound('用户不存在');
    if (target.role === 'admin') throw forbidden('不能驳回管理员账号');
    await run('UPDATE users SET status = ?, reject_reason = ?, updated_at = ? WHERE id = ?', ['rejected', reason, now(), id]);
    await notify(id, { type: 'account_rejected', title: '注册申请被驳回', body: reason, link: '/login' });
    await audit(req.user, 'user.reject', { targetType: 'user', targetId: id, detail: { reason }, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

adminRouter.delete(
  '/users/:id',
  h(async (req, res) => {
    const id = int(req.params.id, { field: '用户' });
    const target = await get('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) throw notFound('用户不存在');
    if (target.role === 'admin') throw forbidden('不能删除管理员账号');
    const used = await get('SELECT COUNT(*) AS n FROM submissions WHERE student_id = ?', [id]);
    if (Number(used?.n || 0) > 0) throw bad('该用户已有提交记录，建议改为停用而不是删除');
    await run('DELETE FROM class_members WHERE student_id = ?', [id]);
    await run('DELETE FROM course_teachers WHERE teacher_id = ?', [id]);
    await run('DELETE FROM users WHERE id = ?', [id]);
    await audit(req.user, 'user.delete', { targetType: 'user', targetId: id, detail: { name: target.name }, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

/* -------------------------------- 课程管理 -------------------------------- */

adminRouter.get(
  '/courses',
  h(async (req, res) => {
    const rows = await all(
      `SELECT c.*,
        (SELECT COUNT(*) FROM course_teachers ct WHERE ct.course_id = c.id) AS teacher_count,
        (SELECT COUNT(DISTINCT cm.student_id) FROM classes cl
          JOIN class_members cm ON cm.class_id = cl.id WHERE cl.course_id = c.id) AS student_count,
        (SELECT COUNT(*) FROM tasks t WHERE t.course_id = c.id) AS task_count,
        (SELECT COUNT(*) FROM classes cl WHERE cl.course_id = c.id) AS class_count
       FROM courses c ORDER BY c.archived, c.id DESC`,
    );
    const teachers = await all(
      `SELECT ct.course_id, u.id, u.name, u.email FROM course_teachers ct
       JOIN users u ON u.id = ct.teacher_id ORDER BY u.name`,
    );
    const classes = await all('SELECT * FROM classes ORDER BY course_id, name');
    for (const course of rows) {
      course.teachers = teachers.filter((t) => t.course_id === course.id).map(({ course_id, ...rest }) => rest);
      course.classes = classes.filter((c) => c.course_id === course.id);
    }
    res.json({ courses: rows });
  }),
);

adminRouter.post(
  '/courses',
  h(async (req, res) => {
    const code = str(req.body.code, { field: '课程编号', min: 2, max: 32 });
    const name = str(req.body.name, { field: '课程名称', min: 2, max: 100 });
    const subject = str(req.body.subject, { field: '科目', max: 64, required: false });
    const term = str(req.body.term, { field: '学期', max: 32, required: false });
    if (await get('SELECT id FROM courses WHERE code = ?', [code])) throw conflict('课程编号已存在');
    const ts = now();
    const result = await run(
      'INSERT INTO courses (code, name, subject, term, archived, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [code, name, subject || '', term || '', 0, req.user.id, ts, ts],
    );
    await audit(req.user, 'course.create', { targetType: 'course', targetId: result.insertId, detail: { code, name }, ip: clientIp(req) });
    res.status(201).json({ id: result.insertId });
  }),
);

adminRouter.patch(
  '/courses/:id',
  h(async (req, res) => {
    const id = int(req.params.id, { field: '课程' });
    const course = await get('SELECT * FROM courses WHERE id = ?', [id]);
    if (!course) throw notFound('课程不存在');
    const sets = [];
    const params = [];
    for (const [key, field, max] of [
      ['name', '课程名称', 100],
      ['subject', '科目', 64],
      ['term', '学期', 32],
    ]) {
      if (req.body[key] !== undefined) {
        sets.push(`${key} = ?`);
        params.push(str(req.body[key], { field, max, required: false }));
      }
    }
    if (req.body.code !== undefined) {
      const code = str(req.body.code, { field: '课程编号', min: 2, max: 32 });
      const dup = await get('SELECT id FROM courses WHERE code = ? AND id <> ?', [code, id]);
      if (dup) throw conflict('课程编号已存在');
      sets.push('code = ?');
      params.push(code);
    }
    if (req.body.archived !== undefined) {
      sets.push('archived = ?');
      params.push(req.body.archived ? 1 : 0);
    }
    if (!sets.length) throw bad('没有需要更新的内容');
    sets.push('updated_at = ?');
    params.push(now());
    params.push(id);
    await run(`UPDATE courses SET ${sets.join(', ')} WHERE id = ?`, params);
    await audit(req.user, 'course.update', { targetType: 'course', targetId: id, detail: Object.keys(req.body), ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

adminRouter.post(
  '/courses/:id/teachers',
  h(async (req, res) => {
    const courseId = int(req.params.id, { field: '课程' });
    const teacherId = int(req.body.teacherId, { field: '老师' });
    const teacher = await get("SELECT * FROM users WHERE id = ? AND role = 'teacher'", [teacherId]);
    if (!teacher) throw notFound('老师账号不存在');
    const exists = await get('SELECT id FROM course_teachers WHERE course_id = ? AND teacher_id = ?', [courseId, teacherId]);
    if (!exists) {
      await run('INSERT INTO course_teachers (course_id, teacher_id, created_at) VALUES (?, ?, ?)', [courseId, teacherId, now()]);
      await notify(teacherId, { type: 'course_assigned', title: '你被分配了新课程', body: '请登录教师端查看。', link: '/teacher' });
    }
    await audit(req.user, 'course.assign_teacher', { targetType: 'course', targetId: courseId, detail: { teacherId }, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

adminRouter.delete(
  '/courses/:id/teachers/:teacherId',
  h(async (req, res) => {
    const courseId = int(req.params.id, { field: '课程' });
    const teacherId = int(req.params.teacherId, { field: '老师' });
    await run('DELETE FROM course_teachers WHERE course_id = ? AND teacher_id = ?', [courseId, teacherId]);
    await audit(req.user, 'course.remove_teacher', { targetType: 'course', targetId: courseId, detail: { teacherId }, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

adminRouter.post(
  '/courses/:id/classes',
  h(async (req, res) => {
    const courseId = int(req.params.id, { field: '课程' });
    const name = str(req.body.name, { field: '班级名称', min: 1, max: 60 });
    const course = await get('SELECT * FROM courses WHERE id = ?', [courseId]);
    if (!course) throw notFound('课程不存在');
    if (await get('SELECT id FROM classes WHERE course_id = ? AND name = ?', [courseId, name])) throw conflict('该班级已存在');
    const result = await run('INSERT INTO classes (course_id, name, created_at) VALUES (?, ?, ?)', [courseId, name, now()]);
    res.status(201).json({ id: result.insertId });
  }),
);

adminRouter.delete(
  '/classes/:id',
  h(async (req, res) => {
    const id = int(req.params.id, { field: '班级' });
    const used = await get('SELECT COUNT(*) AS n FROM tasks WHERE class_id = ?', [id]);
    if (Number(used?.n || 0) > 0) throw bad('该班级下已有任务，无法删除');
    await run('DELETE FROM class_members WHERE class_id = ?', [id]);
    await run('DELETE FROM classes WHERE id = ?', [id]);
    res.json({ ok: true });
  }),
);

adminRouter.get(
  '/courses/:id/students',
  h(async (req, res) => {
    const courseId = int(req.params.id, { field: '课程' });
    const rows = await courseRoster(courseId);
    const classes = await all('SELECT * FROM classes WHERE course_id = ? ORDER BY name', [courseId]);
    res.json({ students: rows, classes });
  }),
);

adminRouter.post(
  '/courses/:id/enroll',
  h(async (req, res) => {
    const courseId = int(req.params.id, { field: '课程' });
    const studentId = int(req.body.studentId, { field: '学生' });
    const classId = int(req.body.classId, { field: '班级' });
    const cls = await get('SELECT * FROM classes WHERE id = ? AND course_id = ?', [classId, courseId]);
    if (!cls) throw notFound('班级不属于该课程');
    const student = await get("SELECT * FROM users WHERE id = ? AND role = 'student'", [studentId]);
    if (!student) throw notFound('学生账号不存在');
    if (await get('SELECT id FROM class_members WHERE class_id = ? AND student_id = ?', [classId, studentId])) {
      throw conflict('该学生已在此班级');
    }
    await run('INSERT INTO class_members (class_id, student_id, created_at) VALUES (?, ?, ?)', [classId, studentId, now()]);
    await notify(studentId, { type: 'enrolled', title: `你已被加入课程《${cls.course_id}》`, body: `班级：${cls.name}`, link: '/student' });
    await audit(req.user, 'course.enroll', { targetType: 'course', targetId: courseId, detail: { studentId, classId }, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

adminRouter.delete(
  '/courses/:id/students/:studentId',
  h(async (req, res) => {
    const courseId = int(req.params.id, { field: '课程' });
    const studentId = int(req.params.studentId, { field: '学生' });
    const classes = await all('SELECT id FROM classes WHERE course_id = ?', [courseId]);
    for (const cls of classes) {
      await run('DELETE FROM class_members WHERE class_id = ? AND student_id = ?', [cls.id, studentId]);
    }
    await audit(req.user, 'course.unenroll', { targetType: 'course', targetId: courseId, detail: { studentId }, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

adminRouter.post(
  '/courses/:id/transfer',
  h(async (req, res) => {
    const courseId = int(req.params.id, { field: '课程' });
    const studentId = int(req.body.studentId, { field: '学生' });
    const classId = int(req.body.classId, { field: '目标班级' });
    const cls = await get('SELECT * FROM classes WHERE id = ? AND course_id = ?', [classId, courseId]);
    if (!cls) throw notFound('目标班级不存在');
    const classes = await all('SELECT id FROM classes WHERE course_id = ?', [courseId]);
    for (const c of classes) {
      await run('DELETE FROM class_members WHERE class_id = ? AND student_id = ?', [c.id, studentId]);
    }
    await run('INSERT INTO class_members (class_id, student_id, created_at) VALUES (?, ?, ?)', [classId, studentId, now()]);
    await audit(req.user, 'course.transfer', { targetType: 'course', targetId: courseId, detail: { studentId, classId }, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

/* --------------------------------- 日志 --------------------------------- */

async function loginLogQuery(query) {
  const clauses = [];
  const params = [];
  if (query.userId) {
    clauses.push('l.user_id = ?');
    params.push(int(query.userId, { field: '用户' }));
  }
  if (query.result === 'success') clauses.push('l.success = 1');
  if (query.result === 'fail') clauses.push('l.success = 0');
  if (query.role) {
    clauses.push('l.role = ?');
    params.push(query.role);
  }
  if (query.q) {
    clauses.push('(l.identifier LIKE ? OR l.ip LIKE ?)');
    const t = likeTerm(query.q);
    params.push(t, t);
  }
  if (query.from) {
    clauses.push('l.created_at >= ?');
    params.push(`${query.from} 00:00:00`);
  }
  if (query.to) {
    clauses.push('l.created_at <= ?');
    params.push(`${query.to} 23:59:59`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await all(
    `SELECT l.*, u.name AS user_name FROM login_logs l
     LEFT JOIN users u ON u.id = l.user_id
     ${where} ORDER BY l.id DESC`,
    params,
  );
  return rows;
}

adminRouter.get(
  '/logs/login',
  h(async (req, res) => {
    const rows = await loginLogQuery(req.query);
    const limit = 200;
    res.json({ logs: rows.slice(0, limit), total: rows.length, limit });
  }),
);

adminRouter.get(
  '/logs/login.csv',
  h(async (req, res) => {
    const rows = await loginLogQuery(req.query);
    const head = '时间,账号,姓名,角色,IP,浏览器,结果,失败原因';
    const lines = rows.map((r) =>
      [
        r.created_at,
        r.identifier,
        r.user_name || '',
        r.role || '',
        r.ip || '',
        String(r.user_agent || '').replace(/,/g, ' '),
        Number(r.success) === 1 ? '成功' : '失败',
        r.reason || '',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    );
    const csv = `\uFEFF${head}\n${lines.join('\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="login-logs.csv"');
    res.send(csv);
  }),
);

adminRouter.get(
  '/logs/audit',
  h(async (req, res) => {
    const clauses = [];
    const params = [];
    if (req.query.action) {
      clauses.push('a.action LIKE ?');
      params.push(likeTerm(req.query.action));
    }
    if (req.query.from) {
      clauses.push('a.created_at >= ?');
      params.push(`${req.query.from} 00:00:00`);
    }
    if (req.query.to) {
      clauses.push('a.created_at <= ?');
      params.push(`${req.query.to} 23:59:59`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await all(
      `SELECT a.*, u.name AS actor_name FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_id
       ${where} ORDER BY a.id DESC`,
      params,
    );
    res.json({ logs: rows.slice(0, 200), total: rows.length });
  }),
);
