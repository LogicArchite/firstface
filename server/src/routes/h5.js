import express from 'express';
import { all, get } from '../db/index.js';
import { bad, forbidden, h, notFound } from '../util/errors.js';
import { str, int } from '../util/validate.js';
import { clientIp } from '../middleware/auth.js';
import { isPast } from '../util/time.js';
import { issueH5Ticket, readH5Ticket } from '../services/h5.js';
import { taskRoster } from '../services/access.js';
import { submitWork } from '../services/submit.js';
import { displayStatus, deadlinePassed } from '../services/submissions.js';
import { consumeToken } from '../services/submit.js';
import { audit } from '../services/logs.js';

export const h5Router = express.Router();

async function loadToken(rawToken) {
  const token = String(rawToken || '');
  if (!/^[a-f0-9]{40}$/.test(token)) throw notFound('二维码链接无效');
  const row = await get('SELECT * FROM collect_tokens WHERE token = ?', [token]);
  if (!row) throw notFound('二维码链接无效');
  if (Number(row.revoked) === 1) throw forbidden('该二维码已被老师作废，请向老师索取新二维码');
  if (isPast(row.expires_at)) throw forbidden('该二维码已过期，请向老师索取新二维码');
  if (Number(row.max_submits) > 0 && Number(row.used_count) >= Number(row.max_submits)) {
    throw forbidden('该二维码已达到提交上限，请联系老师');
  }
  const task = await get(
    `SELECT t.*, c.name AS course_name FROM tasks t JOIN courses c ON c.id = t.course_id WHERE t.id = ?`,
    [row.task_id],
  );
  if (!task) throw notFound('任务不存在');
  if (task.status !== 'open') throw forbidden('该作业已关闭提交');
  const teacher = await get(
    `SELECT u.name FROM users u JOIN course_teachers ct ON ct.teacher_id = u.id WHERE ct.course_id = ? ORDER BY u.id`,
    [task.course_id],
  );
  return { tokenRow: row, task, teacher };
}

export function publicTask(task, tokenRow) {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    courseName: task.course_name,
    allowedTypes: String(task.allowed_types).split(','),
    maxSizeMB: Number(task.max_size_mb),
    deadline: task.deadline,
    deadlinePassed: deadlinePassed(task),
    noteRequired: Number(task.note_required) === 1,
    allowLate: Number(task.allow_late) === 1,
    expiresAt: tokenRow.expires_at,
  };
}

h5Router.get(
  '/:token',
  h(async (req, res) => {
    try {
      const { task, tokenRow, teacher } = await loadToken(req.params.token);
      res.json({ ok: true, task: publicTask(task, tokenRow), teacherName: teacher?.name || '任课老师' });
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, message: err.message });
    }
  }),
);

/** 身份确认：学号 + 姓名（未接微信 OAuth 的降级方案） */
h5Router.post(
  '/:token/verify',
  h(async (req, res) => {
    const { tokenRow, task } = await loadToken(req.params.token);
    const studentNo = str(req.body.studentNo, { field: '学号', min: 2, max: 32 });
    const name = str(req.body.name, { field: '姓名', min: 2, max: 32 });
    const roster = await taskRoster(task);
    const student = roster.find((s) => String(s.student_no || '') === studentNo && String(s.name) === name);
    if (!student) {
      throw forbidden('未在应交名单中找到该学号与姓名，请核对后重试');
    }
    const ticket = issueH5Ticket({ tokenId: tokenRow.id, taskId: task.id, studentId: student.id });
    res.json({
      ok: true,
      ticket,
      student: { id: student.id, name: student.name, studentNo: student.student_no, className: student.class_name },
      task: publicTask(task, tokenRow),
    });
  }),
);

h5Router.post(
  '/:token/submit',
  h(async (req, res) => {
    const { tokenRow, task } = await loadToken(req.params.token);
    let studentId = null;
    let studentName = '';

    const ticket = readH5Ticket(req.body.ticket);
    if (ticket && Number(ticket.t) === Number(tokenRow.id)) {
      const roster = await taskRoster(task);
      const student = roster.find((s) => s.id === Number(ticket.s));
      if (!student) throw forbidden('身份凭据已失效，请重新确认身份');
      studentId = student.id;
      studentName = student.name;
    } else {
      const studentNo = str(req.body.studentNo, { field: '学号', min: 2, max: 32 });
      const name = str(req.body.name, { field: '姓名', min: 2, max: 32 });
      const roster = await taskRoster(task);
      const student = roster.find((s) => String(s.student_no || '') === studentNo && String(s.name) === name);
      if (!student) throw forbidden('未在应交名单中找到该学号与姓名，请核对后重试');
      studentId = student.id;
      studentName = student.name;
    }

    const note = str(req.body.note, { field: '备注', max: 1000, required: Number(task.note_required) === 1 });
    const files = Array.isArray(req.body.files) ? req.body.files.map((v) => int(v, { field: '文件' })) : [];
    if (!files.length) throw bad('请至少上传一个文件');

    const existing = await get('SELECT * FROM submissions WHERE task_id = ? AND student_id = ?', [task.id, studentId]);
    const result = await submitWork({ task, studentId, studentName, files, note, source: 'h5', ip: clientIp(req) });
    await consumeToken(tokenRow.id);
    await audit(
      { id: studentId, role: 'student' },
      'submission.submit_h5',
      { targetType: 'submission', targetId: result.submission.id, detail: { taskId: task.id, version: result.version, tokenId: tokenRow.id }, ip: clientIp(req) },
    );
    res.status(201).json({
      ok: true,
      message: existing ? `已更新为 v${result.version}` : '提交成功',
      version: result.version,
      late: result.late,
      status: displayStatus(result.submission),
    });
  }),
);

/** 查询某个学生在本任务下的提交状态（扫码后回显） */
h5Router.post(
  '/:token/status',
  h(async (req, res) => {
    const { tokenRow, task } = await loadToken(req.params.token);
    const ticket = readH5Ticket(req.body.ticket);
    if (!ticket || Number(ticket.t) !== Number(tokenRow.id)) throw forbidden('请先确认身份');
    const submission = await get('SELECT * FROM submissions WHERE task_id = ? AND student_id = ?', [task.id, Number(ticket.s)]);
    res.json({
      submission: submission
        ? { version: submission.current_version, status: displayStatus(submission), submittedAt: submission.submitted_at, isLate: Number(submission.is_late) === 1 }
        : null,
    });
  }),
);
