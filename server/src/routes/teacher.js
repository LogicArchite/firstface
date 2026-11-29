import express from 'express';
import fs from 'node:fs';
import archiver from 'archiver';
import QRCode from 'qrcode';
import { all, get, run } from '../db/index.js';
import { bad, conflict, forbidden, h, notFound } from '../util/errors.js';
import { str, int, bool, datetime, oneOf } from '../util/validate.js';
import { authenticate, requireRole, clientIp } from '../middleware/auth.js';
import { audit, notify } from '../services/logs.js';
import { addMinutes, lastDays, now, isPast } from '../util/time.js';
import { randomToken } from '../services/auth.js';
import { courseSummaryForTeacher, courseRoster, teacherCourse, teacherTask, taskRoster } from '../services/access.js';
import {
  deadlinePassed,
  displayStatus,
  missingStudents,
  submissionDetail,
  taskProgress,
  taskSubmissions,
} from '../services/submissions.js';
import { filePathOf, humanSize } from '../services/storage.js';
import { ALLOWED_GROUPS, lanPublicUrl } from '../config.js';

export const teacherRouter = express.Router();
teacherRouter.use(authenticate, requireRole('teacher'));

const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 120);

/* -------------------------------- 课程 -------------------------------- */

teacherRouter.get(
  '/courses',
  h(async (req, res) => {
    res.json({ courses: await courseSummaryForTeacher(req.user.id) });
  }),
);

teacherRouter.get(
  '/courses/:id',
  h(async (req, res) => {
    const course = await teacherCourse(req.user.id, int(req.params.id, { field: '课程' }));
    const [students, classes, tasks] = await Promise.all([
      courseRoster(course.id),
      all('SELECT * FROM classes WHERE course_id = ? ORDER BY name', [course.id]),
      all(
        `SELECT t.*,
           (SELECT COUNT(*) FROM submissions s WHERE s.task_id = t.id) AS submitted_count
         FROM tasks t WHERE t.course_id = ? AND t.teacher_id = ?
         ORDER BY t.id DESC`,
        [course.id, req.user.id],
      ),
    ]);
    res.json({ course, students, classes, tasks });
  }),
);

/* -------------------------------- 任务 -------------------------------- */

teacherRouter.get(
  '/tasks',
  h(async (req, res) => {
    const params = [req.user.id];
    let where = 'WHERE t.teacher_id = ?';
    if (req.query.courseId) {
      where += ' AND t.course_id = ?';
      params.push(int(req.query.courseId, { field: '课程' }));
    }
    const rows = await all(
      `SELECT t.*, c.name AS course_name, cl.name AS class_name,
        (SELECT COUNT(*) FROM submissions s WHERE s.task_id = t.id) AS submitted_count,
        (SELECT COUNT(*) FROM submissions s WHERE s.task_id = t.id AND s.status IN ('submitted','viewed')) AS pending_count
       FROM tasks t
       JOIN courses c ON c.id = t.course_id
       LEFT JOIN classes cl ON cl.id = t.class_id
       ${where}
       ORDER BY t.id DESC`,
      params,
    );
    res.json({ tasks: rows });
  }),
);

teacherRouter.post(
  '/tasks',
  h(async (req, res) => {
    const courseId = int(req.body.courseId, { field: '课程' });
    await teacherCourse(req.user.id, courseId);
    const title = str(req.body.title, { field: '作业名称', min: 2, max: 150 });
    const description = str(req.body.description, { field: '作业说明', max: 2000, required: false });
    const classId = req.body.classId ? int(req.body.classId, { field: '班级' }) : null;
    if (classId) {
      const cls = await get('SELECT * FROM classes WHERE id = ? AND course_id = ?', [classId, courseId]);
      if (!cls) throw notFound('班级不属于该课程');
    }
    const allowed = Array.isArray(req.body.allowedTypes) ? req.body.allowedTypes : ['file', 'image', 'video'];
    const allowedTypes = allowed.filter((t) => ALLOWED_GROUPS.includes(t));
    if (!allowedTypes.length) throw bad('至少允许一种文件类型');
    const maxSizeMB = int(req.body.maxSizeMB, { field: '单文件大小上限', min: 1, max: 2048, fallback: 200 });
    const deadlineAt = req.body.deadline ? datetime(req.body.deadline, { field: '截止时间' }) : null;
    const noteRequired = bool(req.body.noteRequired) ? 1 : 0;
    const allowLate = bool(req.body.allowLate) ? 1 : 0;
    const ts = now();

    const result = await run(
      `INSERT INTO tasks (course_id, class_id, teacher_id, title, description, allowed_types, max_size_mb, deadline,
        note_required, allow_late, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [courseId, classId, req.user.id, title, description || null, allowedTypes.join(','), maxSizeMB, deadlineAt,
        noteRequired, allowLate, 'open', ts, ts],
    );
    const task = await get('SELECT * FROM tasks WHERE id = ?', [result.insertId]);
    const roster = await taskRoster(task);
    await notify(
      roster.map((s) => s.id),
      {
        type: 'task_created',
        title: `新作业：${title}`,
        body: `课程《${req.body.courseName || task.course_id}》${deadlineAt ? ` · 截止 ${deadlineAt}` : ''}`,
        link: `/student/tasks/${task.id}`,
      },
    );
    await audit(req.user, 'task.create', { targetType: 'task', targetId: task.id, detail: { title, classId }, ip: clientIp(req) });
    res.status(201).json({ task });
  }),
);

teacherRouter.patch(
  '/tasks/:id',
  h(async (req, res) => {
    const task = await teacherTask(req.user.id, int(req.params.id, { field: '任务' }));
    const sets = [];
    const params = [];
    if (req.body.title !== undefined) {
      sets.push('title = ?');
      params.push(str(req.body.title, { field: '作业名称', min: 2, max: 150 }));
    }
    if (req.body.description !== undefined) {
      sets.push('description = ?');
      params.push(str(req.body.description, { field: '作业说明', max: 2000, required: false }) || null);
    }
    if (req.body.allowedTypes !== undefined) {
      const allowed = (Array.isArray(req.body.allowedTypes) ? req.body.allowedTypes : []).filter((t) => ALLOWED_GROUPS.includes(t));
      if (!allowed.length) throw bad('至少允许一种文件类型');
      sets.push('allowed_types = ?');
      params.push(allowed.join(','));
    }
    if (req.body.maxSizeMB !== undefined) {
      sets.push('max_size_mb = ?');
      params.push(int(req.body.maxSizeMB, { field: '大小上限', min: 1, max: 2048 }));
    }
    if (req.body.deadline !== undefined) {
      sets.push('deadline = ?');
      params.push(req.body.deadline ? datetime(req.body.deadline, { field: '截止时间' }) : null);
    }
    if (req.body.noteRequired !== undefined) {
      sets.push('note_required = ?');
      params.push(bool(req.body.noteRequired) ? 1 : 0);
    }
    if (req.body.allowLate !== undefined) {
      sets.push('allow_late = ?');
      params.push(bool(req.body.allowLate) ? 1 : 0);
    }
    if (req.body.status !== undefined) {
      sets.push('status = ?');
      params.push(oneOf(req.body.status, ['open', 'closed'], { field: '任务状态' }));
    }
    if (!sets.length) throw bad('没有需要更新的内容');
    sets.push('updated_at = ?');
    params.push(now());
    params.push(task.id);
    await run(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`, params);
    await audit(req.user, 'task.update', { targetType: 'task', targetId: task.id, detail: Object.keys(req.body), ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

teacherRouter.delete(
  '/tasks/:id',
  h(async (req, res) => {
    const task = await teacherTask(req.user.id, int(req.params.id, { field: '任务' }));
    const n = await get('SELECT COUNT(*) AS n FROM submissions WHERE task_id = ?', [task.id]);
    if (Number(n?.n || 0) > 0) throw bad('已有学生提交，不能删除；可改为「关闭任务」');
    await run('DELETE FROM collect_tokens WHERE task_id = ?', [task.id]);
    await run('DELETE FROM tasks WHERE id = ?', [task.id]);
    await audit(req.user, 'task.delete', { targetType: 'task', targetId: task.id, detail: { title: task.title }, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

teacherRouter.get(
  '/tasks/:id',
  h(async (req, res) => {
    const task = await teacherTask(req.user.id, int(req.params.id, { field: '任务' }));
    const [progress, roster, submissions, missing, tokens] = await Promise.all([
      taskProgress(task),
      taskRoster(task),
      taskSubmissions(task.id),
      missingStudents(task),
      all('SELECT * FROM collect_tokens WHERE task_id = ? ORDER BY id DESC', [task.id]),
    ]);
    const marked = submissions.map((s) => ({
      ...s,
      display: displayStatus(s),
      canModify: false,
    }));
    res.json({
      task: { ...task, deadlinePassed: deadlinePassed(task) },
      progress,
      roster,
      submissions: marked,
      missing,
      tokens: tokens.map((t) => ({
        ...t,
        expired: isPast(t.expires_at),
        url: `${lanPublicUrl()}/h5/submit/${t.token}`,
      })),
    });
  }),
);

/* ------------------------------ 二维码令牌 ------------------------------ */

teacherRouter.post(
  '/tasks/:id/qr',
  h(async (req, res) => {
    const task = await teacherTask(req.user.id, int(req.params.id, { field: '任务' }));
    const ttl = int(req.body.ttlMinutes, { field: '有效期', min: 5, max: 60 * 24 * 30, fallback: 120 });
    const maxSubmits = int(req.body.maxSubmits, { field: '最大提交数', min: 0, max: 5000, fallback: 0 });
    let expiresAt = addMinutes(ttl);
    if (task.deadline && String(task.deadline) < expiresAt) expiresAt = task.deadline;
    const token = randomToken(20);
    const result = await run(
      'INSERT INTO collect_tokens (token, task_id, created_by, expires_at, max_submits, used_count, revoked, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [token, task.id, req.user.id, expiresAt, maxSubmits, 0, 0, now()],
    );
    const url = `${lanPublicUrl()}/h5/submit/${token}`;
    const dataUrl = await QRCode.toDataURL(url, {
      margin: 1,
      width: 640,
      color: { dark: '#111111', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    });
    await audit(req.user, 'token.create', { targetType: 'task', targetId: task.id, detail: { expiresAt }, ip: clientIp(req) });
    res.status(201).json({ id: result.insertId, token, url, image: dataUrl, expiresAt, maxSubmits });
  }),
);

teacherRouter.post(
  '/tokens/:id/revoke',
  h(async (req, res) => {
    const id = int(req.params.id, { field: '令牌' });
    const row = await get('SELECT * FROM collect_tokens WHERE id = ?', [id]);
    if (!row) throw notFound('二维码不存在');
    await teacherTask(req.user.id, row.task_id);
    await run('UPDATE collect_tokens SET revoked = ? WHERE id = ?', [1, id]);
    await audit(req.user, 'token.revoke', { targetType: 'task', targetId: row.task_id, detail: { tokenId: id }, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

teacherRouter.get(
  '/tasks/:id/qr-image',
  h(async (req, res) => {
    const task = await teacherTask(req.user.id, int(req.params.id, { field: '任务' }));
    const token = str(req.query.token, { field: '令牌', max: 60 });
    const row = await get('SELECT * FROM collect_tokens WHERE token = ? AND task_id = ?', [token, task.id]);
    if (!row) throw notFound('二维码不存在');
    const url = `${lanPublicUrl()}/h5/submit/${row.token}`;
    const png = await QRCode.toBuffer(url, { margin: 1, width: 720, color: { dark: '#111111', light: '#ffffff' } });
    res.setHeader('Content-Type', 'image/png');
    res.send(png);
  }),
);

/* ------------------------------ 查阅与批改 ------------------------------ */

async function loadSubmissionForTeacher(user, id) {
  const submission = await get('SELECT * FROM submissions WHERE id = ?', [id]);
  if (!submission) throw notFound('提交不存在');
  const task = await teacherTask(user.id, submission.task_id);
  const student = await get('SELECT id, name, student_no, email, phone FROM users WHERE id = ?', [submission.student_id]);
  return { submission, task, student };
}

teacherRouter.get(
  '/submissions/:id',
  h(async (req, res) => {
    const { submission, task, student } = await loadSubmissionForTeacher(req.user, int(req.params.id, { field: '提交' }));
    const detail = await submissionDetail(submission.id);
    const shouldMark = String(req.query.markViewed || '') === '1';
    if (shouldMark && submission.status === 'submitted') {
      await run('UPDATE submissions SET status = ?, viewed_at = ?, updated_at = ? WHERE id = ?', [
        'viewed',
        now(),
        now(),
        submission.id,
      ]);
      detail.status = 'viewed';
      detail.viewed_at = now();
      await audit(req.user, 'submission.view', { targetType: 'submission', targetId: submission.id, ip: clientIp(req) });
    }
    res.json({
      submission: { ...detail, display: displayStatus(detail) },
      task,
      student,
      history: await all(
        `SELECT * FROM audit_logs WHERE target_type = 'submission' AND target_id = ? ORDER BY id DESC`,
        [submission.id],
      ),
    });
  }),
);

teacherRouter.post(
  '/submissions/:id/view',
  h(async (req, res) => {
    const { submission } = await loadSubmissionForTeacher(req.user, int(req.params.id, { field: '提交' }));
    if (submission.status === 'submitted') {
      await run('UPDATE submissions SET status = ?, viewed_at = ?, updated_at = ? WHERE id = ?', ['viewed', now(), now(), submission.id]);
    }
    await audit(req.user, 'submission.view', { targetType: 'submission', targetId: submission.id, ip: clientIp(req) });
    res.json({ ok: true, status: 'viewed' });
  }),
);

teacherRouter.post(
  '/submissions/:id/return',
  h(async (req, res) => {
    const { submission, task } = await loadSubmissionForTeacher(req.user, int(req.params.id, { field: '提交' }));
    const reason = str(req.body.reason, { field: '打回原因', min: 2, max: 500 });
    if (submission.status === 'returned') throw conflict('该作业已是打回状态');
    await run(
      'UPDATE submissions SET status = ?, return_reason = ?, returned_at = ?, graded_at = NULL, grade = NULL, comment = NULL, updated_at = ? WHERE id = ?',
      ['returned', reason, now(), now(), submission.id],
    );
    await notify(submission.student_id, {
      type: 'submission_returned',
      title: `作业被打回：${task.title}`,
      body: reason,
      link: `/student/tasks/${task.id}`,
    });
    await audit(req.user, 'submission.return', {
      targetType: 'submission',
      targetId: submission.id,
      detail: { reason, taskId: task.id },
      ip: clientIp(req),
    });
    res.json({ ok: true });
  }),
);

teacherRouter.post(
  '/submissions/:id/grade',
  h(async (req, res) => {
    const { submission, task } = await loadSubmissionForTeacher(req.user, int(req.params.id, { field: '提交' }));
    const grade = req.body.grade !== undefined ? str(req.body.grade, { field: '分数', max: 16, required: false }) : '';
    const comment = req.body.comment !== undefined ? str(req.body.comment, { field: '批语', max: 1000, required: false }) : '';
    await run(
      'UPDATE submissions SET status = ?, grade = ?, comment = ?, graded_at = ?, return_reason = NULL, updated_at = ? WHERE id = ?',
      ['graded', grade || null, comment || null, now(), now(), submission.id],
    );
    await notify(submission.student_id, {
      type: 'submission_graded',
      title: `作业已批改：${task.title}`,
      body: grade ? `得分 ${grade}${comment ? ` · ${comment}` : ''}` : comment || '老师已完成批改',
      link: `/student/tasks/${task.id}`,
    });
    await audit(req.user, 'submission.grade', {
      targetType: 'submission',
      targetId: submission.id,
      detail: { grade, comment, taskId: task.id },
      ip: clientIp(req),
    });
    res.json({ ok: true });
  }),
);

teacherRouter.post(
  '/submissions/:id/feature',
  h(async (req, res) => {
    const { submission, task } = await loadSubmissionForTeacher(req.user, int(req.params.id, { field: '提交' }));
    const featured = bool(req.body.featured) ? 1 : 0;
    if (featured && submission.status === 'returned') throw bad('被打回的作业不能设为优秀作业');
    await run('UPDATE submissions SET is_featured = ?, featured_at = ?, updated_at = ? WHERE id = ?', [
      featured,
      featured ? now() : null,
      now(),
      submission.id,
    ]);
    if (featured) {
      await notify(submission.student_id, {
        type: 'submission_featured',
        title: `你的作业被展示：${task.title}`,
        body: '老师将本次作业设为优秀作业，已进入课程展示区。',
        link: `/student/courses/${task.course_id}`,
      });
    }
    await audit(req.user, featured ? 'submission.feature' : 'submission.unfeature', {
      targetType: 'submission',
      targetId: submission.id,
      ip: clientIp(req),
    });
    res.json({ ok: true, featured });
  }),
);

teacherRouter.get(
  '/submissions/:id/file/:fileId',
  h(async (req, res) => {
    const { task } = await loadSubmissionForTeacher(req.user, int(req.params.id, { field: '提交' }));
    const file = await get(
      `SELECT f.* FROM files f
       JOIN submission_files sf ON sf.file_id = f.id
       JOIN submission_versions v ON v.id = sf.version_id
       JOIN submissions s ON s.id = v.submission_id
       WHERE f.id = ? AND s.task_id = ?`,
      [int(req.params.fileId, { field: '文件' }), task.id],
    );
    if (!file) throw notFound('文件不存在');
    const path = filePathOf(file.stored_name);
    if (!fs.existsSync(path)) throw notFound('文件已丢失');
    res.download(path, file.original_name);
  }),
);

/* ------------------------------- 批量下载 ------------------------------- */

teacherRouter.get(
  '/tasks/:id/export',
  h(async (req, res) => {
    const task = await teacherTask(req.user.id, int(req.params.id, { field: '任务' }));
    const subs = await taskSubmissions(task.id);
    if (!subs.length) throw bad('该任务还没有任何提交');

    const zipName = `作业_${safeName(task.title)}_${now().replace(/[-: ]/g, '')}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="export.zip"; filename*=UTF-8''${encodeURIComponent(zipName)}`);
    const archive = archiver('zip', { zlib: { level: 6 } });
    archive.on('warning', () => {});
    archive.pipe(res);

    const rows = [];
    for (const sub of subs) {
      const detail = await submissionDetail(sub.id);
      const version = detail.current;
      const label = `${sub.student_no || sub.student_id}-${safeName(sub.name)}-v${detail.current_version}`;
      rows.push([
        sub.student_no || '',
        sub.name,
        detail.current_version,
        sub.status,
        sub.submitted_at,
        Number(sub.is_late) === 1 ? '逾期' : '按时',
        (version?.note || '').replace(/[\r\n,]/g, ' '),
      ]);
      for (const file of version?.files || []) {
        const p = filePathOf((await get('SELECT stored_name FROM files WHERE id = ?', [file.id]))?.stored_name || '');
        if (p && fs.existsSync(p)) {
          const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '';
          archive.file(p, { name: `${label}${file.kind === 'image' ? `_图片` : ''}${ext}` });
        }
      }
    }
    const csv = `\uFEFF学号,姓名,版本,状态,提交时间,是否逾期,备注\n${rows
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n')}`;
    archive.append(csv, { name: '作业汇总.csv' });
    await audit(req.user, 'task.export', { targetType: 'task', targetId: task.id, ip: clientIp(req) });
    await archive.finalize();
  }),
);

/* --------------------------------- 统计 --------------------------------- */

teacherRouter.get(
  '/stats',
  h(async (req, res) => {
    const days = 14;
    const since = `${lastDays(days)[0]} 00:00:00`;
    const courseIds = (await courseSummaryForTeacher(req.user.id)).map((c) => c.id);
    if (!courseIds.length) {
      return res.json({
        courses: 0,
        tasks: 0,
        openTasks: 0,
        submissions: 0,
        pendingReview: 0,
        featured: 0,
        students: 0,
        daily: lastDays(days).map((date) => ({ date, count: 0 })),
        statusDist: [],
      });
    }
    const inClause = courseIds.map(() => '?').join(', ');
    const taskAgg = await get(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_tasks
       FROM tasks WHERE teacher_id = ?`,
      [req.user.id],
    );
    const students = await get(
      `SELECT COUNT(DISTINCT cm.student_id) AS n FROM classes cl
       JOIN class_members cm ON cm.class_id = cl.id
       WHERE cl.course_id IN (${inClause})`,
      courseIds,
    );
    const subs = await all(
      `SELECT s.status, s.is_featured, s.submitted_at, s.is_late FROM submissions s
       JOIN tasks t ON t.id = s.task_id
       WHERE t.teacher_id = ?`,
      [req.user.id],
    );
    const pending = subs.filter((s) => s.status === 'submitted' || s.status === 'viewed').length;
    const dailyMap = new Map(lastDays(days).map((d) => [d, 0]));
    for (const s of subs) {
      const key = String(s.submitted_at).slice(0, 10);
      if (dailyMap.has(key)) dailyMap.set(key, dailyMap.get(key) + 1);
    }
    const statusDist = ['submitted', 'viewed', 'returned', 'graded'].map((code) => ({
      code,
      count: subs.filter((s) => s.status === code).length,
    }));
    res.json({
      courses: courseIds.length,
      tasks: Number(taskAgg?.total || 0),
      openTasks: Number(taskAgg?.open_tasks || 0),
      students: Number(students?.n || 0),
      submissions: subs.length,
      pendingReview: pending,
      featured: subs.filter((s) => Number(s.is_featured) === 1).length,
      daily: [...dailyMap.entries()].map(([date, count]) => ({ date, count })),
      statusDist,
      recentSince: since,
    });
  }),
);
