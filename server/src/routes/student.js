import express from 'express';
import fs from 'node:fs';
import { all, get, run, tx } from '../db/index.js';
import { bad, conflict, forbidden, h, notFound } from '../util/errors.js';
import { str, int } from '../util/validate.js';
import { authenticate, requireRole, clientIp } from '../middleware/auth.js';
import { audit, notify } from '../services/logs.js';
import { now } from '../util/time.js';
import { studentCourses, studentTask } from '../services/access.js';
import { displayStatus, submitPermission, submissionDetail, deadlinePassed } from '../services/submissions.js';
import { filePathOf } from '../services/storage.js';

export const studentRouter = express.Router();
studentRouter.use(authenticate, requireRole('student'));

/* ------------------------------- 课程与任务 ------------------------------- */

studentRouter.get(
  '/courses',
  h(async (req, res) => {
    res.json({ courses: await studentCourses(req.user.id) });
  }),
);

studentRouter.get(
  '/courses/:id',
  h(async (req, res) => {
    const courseId = int(req.params.id, { field: '课程' });
    const course = await get('SELECT * FROM courses WHERE id = ? AND archived = 0', [courseId]);
    if (!course) throw notFound('课程不存在');
    const member = await get(
      `SELECT 1 AS ok FROM classes cl JOIN class_members cm ON cm.class_id = cl.id
       WHERE cl.course_id = ? AND cm.student_id = ?`,
      [courseId, req.user.id],
    );
    if (!member) throw forbidden('你不在该课程名单中');

    const tasks = await all(
      `SELECT t.*, c.name AS course_name, cl.name AS class_name,
        s.status AS submission_status, s.id AS submission_id, s.is_featured, s.is_late,
        s.current_version, s.submitted_at
       FROM tasks t
       JOIN courses c ON c.id = t.course_id
       LEFT JOIN classes cl ON cl.id = t.class_id
       LEFT JOIN submissions s ON s.task_id = t.id AND s.student_id = ?
       WHERE t.course_id = ? AND t.status = 'open'
         AND EXISTS (SELECT 1 FROM class_members cm WHERE cm.student_id = ? AND (t.class_id IS NULL OR cm.class_id = t.class_id))
       ORDER BY t.id DESC`,
      [req.user.id, courseId, req.user.id],
    );
    for (const task of tasks) {
      task.display = displayStatus(task.submission_status ? { status: task.submission_status } : null);
      task.deadlinePassed = deadlinePassed(task);
    }

    const teachers = await all(
      `SELECT u.id, u.name, u.email FROM users u
       JOIN course_teachers ct ON ct.teacher_id = u.id
       WHERE ct.course_id = ? AND u.status = 'active' ORDER BY u.id`,
      [courseId],
    );

    const featured = await all(
      `SELECT s.id, s.grade, s.comment, s.featured_at, s.current_version,
          u.name, u.student_no, t.title AS task_title, t.id AS task_id
       FROM submissions s
       JOIN users u ON u.id = s.student_id
       JOIN tasks t ON t.id = s.task_id
       WHERE t.course_id = ? AND s.is_featured = 1
       ORDER BY s.featured_at DESC`,
      [courseId],
    );
    for (const item of featured) {
      const detail = await submissionDetail(item.id);
      item.files = detail?.current?.files || [];
      item.note = detail?.current?.note || null;
    }

    res.json({ course, tasks, teachers, featured });
  }),
);

studentRouter.get(
  '/tasks/:id',
  h(async (req, res) => {
    const task = await studentTask(req.user.id, int(req.params.id, { field: '任务' }));
    const submission = await get('SELECT * FROM submissions WHERE task_id = ? AND student_id = ?', [task.id, req.user.id]);
    const detail = submission ? await submissionDetail(submission.id) : null;
    const permission = submitPermission(task, submission);
    const teacher = await get(
      `SELECT u.id, u.name, u.email FROM users u
       JOIN course_teachers ct ON ct.teacher_id = u.id
       WHERE ct.course_id = ? AND u.status = 'active'`,
      [task.course_id],
    );
    res.json({
      task: { ...task, deadlinePassed: deadlinePassed(task) },
      submission: detail ? { ...detail, display: displayStatus(detail) } : null,
      permission,
      teacher,
    });
  }),
);

/* --------------------------------- 提交 --------------------------------- */

studentRouter.post(
  '/tasks/:id/submit',
  h(async (req, res) => {
    const task = await studentTask(req.user.id, int(req.params.id, { field: '任务' }));
    const existing = await get('SELECT * FROM submissions WHERE task_id = ? AND student_id = ?', [task.id, req.user.id]);
    const permission = submitPermission(task, existing);
    if (!permission.allowed) throw conflict(permission.reason);

    const note = str(req.body.note, { field: '备注', max: 1000, required: Boolean(task.note_required) });
    if (!Boolean(task.note_required) && !note) {
      // 备注选填时也允许为空
    }
    const fileIds = Array.isArray(req.body.files) ? req.body.files.map((v) => int(v, { field: '文件' })).slice(0, 20) : [];
    if (!fileIds.length) throw bad('请至少上传一个文件');

    const allowed = String(task.allowed_types).split(',');
    const files = [];
    for (const id of fileIds) {
      const file = await get('SELECT * FROM files WHERE id = ? AND owner_id = ?', [id, req.user.id]);
      if (!file) throw notFound('上传的文件不存在或不属于你');
      if (file.size > task.max_size_mb * 1024 * 1024) throw bad(`文件「${file.original_name}」超过 ${task.max_size_mb}MB 上限`);
      if (!allowed.includes(file.kind)) throw bad(`任务不允许上传该类型（${file.kind}）`);
      files.push(file);
    }

    const ts = now();
    const late = deadlinePassed(task) ? 1 : 0;
    const source = req.body.source === 'h5' ? 'h5' : 'web';

    let submissionId = existing?.id;
    let versionNo = 1;

    await tx(async (q) => {
      if (!submissionId) {
        const res = await q.run(
          `INSERT INTO submissions (task_id, student_id, status, current_version, is_late, submitted_at, viewed_at,
            returned_at, graded_at, grade, comment, return_reason, is_featured, featured_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [task.id, req.user.id, 'submitted', 1, late, ts, null, null, null, null, null, null, 0, null, ts],
        );
        submissionId = res.insertId;
        versionNo = 1;
      } else {
        versionNo = Number(existing.current_version) + 1;
        await q.run(
          `UPDATE submissions SET status = 'submitted', current_version = ?, is_late = ?, submitted_at = ?,
            viewed_at = NULL, graded_at = NULL, grade = NULL, comment = NULL, returned_at = NULL,
            updated_at = ? WHERE id = ?`,
          [versionNo, late, ts, ts, submissionId],
        );
      }
      const version = await q.run(
        'INSERT INTO submission_versions (submission_id, version_no, note, is_late, source, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [submissionId, versionNo, note || null, late, source, clientIp(req), ts],
      );
      for (let i = 0; i < files.length; i += 1) {
        await q.run('INSERT INTO submission_files (version_id, file_id, sort) VALUES (?, ?, ?)', [version.insertId, files[i].id, i]);
      }
    });

    const teacher = await get(
      `SELECT u.id FROM users u JOIN course_teachers ct ON ct.teacher_id = u.id WHERE ct.course_id = ? ORDER BY u.id`,
      [task.course_id],
    );
    if (teacher) {
      await notify(teacher.id, {
        type: versionNo > 1 ? 'submission_updated' : 'submission_new',
        title: `${versionNo > 1 ? '重新提交' : '新提交'}：${req.user.name} · ${task.title}`,
        body: late ? '（逾期提交）' : null,
        link: `/teacher/tasks/${task.id}`,
      });
    }
    await audit(req.user, 'submission.submit', {
      targetType: 'submission',
      targetId: submissionId,
      detail: { taskId: task.id, version: versionNo, late: Boolean(late), files: files.length },
      ip: clientIp(req),
    });
    const detail = await submissionDetail(submissionId);
    res.status(201).json({ submission: { ...detail, display: displayStatus(detail) }, version: versionNo, late: Boolean(late) });
  }),
);

/* ------------------------------- 我的提交 ------------------------------- */

studentRouter.get(
  '/submissions',
  h(async (req, res) => {
    const rows = await all(
      `SELECT s.*, t.title AS task_title, t.deadline, t.course_id, c.name AS course_name
       FROM submissions s
       JOIN tasks t ON t.id = s.task_id
       JOIN courses c ON c.id = t.course_id
       WHERE s.student_id = ?
       ORDER BY s.submitted_at DESC`,
      [req.user.id],
    );
    const list = [];
    for (const row of rows) {
      const versions = await all(
        'SELECT version_no, note, created_at, is_late FROM submission_versions WHERE submission_id = ? ORDER BY version_no DESC',
        [row.id],
      );
      const fileCount = await get(
        `SELECT COUNT(*) AS n FROM submission_files sf
         JOIN submission_versions v ON v.id = sf.version_id
         WHERE v.submission_id = ?`,
        [row.id],
      );
      list.push({ ...row, display: displayStatus(row), versions, fileCount: Number(fileCount?.n || 0) });
    }
    res.json({ submissions: list });
  }),
);

studentRouter.get(
  '/submissions/:id',
  h(async (req, res) => {
    const submission = await get('SELECT * FROM submissions WHERE id = ? AND student_id = ?', [
      int(req.params.id, { field: '提交' }),
      req.user.id,
    ]);
    if (!submission) throw notFound('提交不存在');
    const detail = await submissionDetail(submission.id);
    const task = await get('SELECT * FROM tasks WHERE id = ?', [submission.task_id]);
    res.json({ submission: { ...detail, display: displayStatus(detail) }, task });
  }),
);

studentRouter.get(
  '/files/:id',
  h(async (req, res) => {
    const file = await get('SELECT * FROM files WHERE id = ? AND owner_id = ?', [
      int(req.params.id, { field: '文件' }),
      req.user.id,
    ]);
    if (!file) throw notFound('文件不存在');
    const path = filePathOf(file.stored_name);
    if (!fs.existsSync(path)) throw notFound('文件已丢失');
    res.download(path, file.original_name);
  }),
);

/* -------------------------------- 通知 -------------------------------- */

studentRouter.get(
  '/notifications',
  h(async (req, res) => {
    const rows = await all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC', [req.user.id]);
    const unread = rows.filter((r) => !r.read_at).length;
    res.json({ notifications: rows.slice(0, 100), unread, total: rows.length });
  }),
);

studentRouter.post(
  '/notifications/read',
  h(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map((v) => int(v, { field: '通知' })) : [];
    if (ids.length) {
      for (const id of ids) {
        await run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', [now(), id, req.user.id]);
      }
    } else {
      await run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [now(), req.user.id]);
    }
    res.json({ ok: true });
  }),
);
