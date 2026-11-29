import express from 'express';
import { all, get, run } from '../db/index.js';
import { bad, forbidden, h, notFound } from '../util/errors.js';
import { str, int } from '../util/validate.js';
import { authenticate, requireRole, clientIp } from '../middleware/auth.js';
import { now } from '../util/time.js';
import { conversationAccess, findOrCreateConversation, studentHasTeacher } from '../services/access.js';
import { notify } from '../services/logs.js';

export const messageRouter = express.Router();
messageRouter.use(authenticate);

function peerOf(conv, userId) {
  return Number(conv.student_id) === Number(userId) ? Number(conv.teacher_id) : Number(conv.student_id);
}

messageRouter.get(
  '/conversations',
  h(async (req, res) => {
    const rows = await all(
      'SELECT * FROM conversations WHERE student_id = ? OR teacher_id = ? ORDER BY last_message_at DESC, id DESC',
      [req.user.id, req.user.id],
    );
    const list = [];
    for (const conv of rows) {
      const peerId = peerOf(conv, req.user.id);
      const peer = await get('SELECT id, name, role, student_no FROM users WHERE id = ?', [peerId]);
      const last = await get('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC', [conv.id]);
      const unread = await get('SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL', [
        conv.id,
        req.user.id,
      ]);
      const course = conv.course_id ? await get('SELECT name FROM courses WHERE id = ?', [conv.course_id]) : null;
      list.push({
        id: conv.id,
        peerId,
        peerName: peer?.name || '未知用户',
        peerRole: peer?.role,
        courseName: course?.name || null,
        lastMessage: last ? String(last.body).slice(0, 60) : '',
        lastMessageAt: last?.created_at || conv.created_at,
        unread: Number(unread?.n || 0),
      });
    }
    res.json({ conversations: list });
  }),
);

messageRouter.get(
  '/contacts',
  h(async (req, res) => {
    if (req.user.role === 'teacher') {
      const students = await all(
        `SELECT DISTINCT u.id, u.name, u.student_no, c.name AS course_name
         FROM course_teachers ct
         JOIN classes cl ON cl.course_id = ct.course_id
         JOIN class_members cm ON cm.class_id = cl.id
         JOIN users u ON u.id = cm.student_id
         JOIN courses c ON c.id = ct.course_id
         WHERE ct.teacher_id = ? AND u.status = 'active'
         ORDER BY u.student_no`,
        [req.user.id],
      );
      return res.json({ contacts: students });
    }
    const teachers = await all(
      `SELECT DISTINCT u.id, u.name, c.name AS course_name
       FROM class_members cm
       JOIN classes cl ON cl.id = cm.class_id
       JOIN course_teachers ct ON ct.course_id = cl.course_id
       JOIN users u ON u.id = ct.teacher_id
       JOIN courses c ON c.id = ct.course_id
       WHERE cm.student_id = ? AND u.status = 'active'
       ORDER BY u.name`,
      [req.user.id],
    );
    res.json({ contacts: teachers });
  }),
);

messageRouter.get(
  '/:id',
  h(async (req, res) => {
    const conv = await conversationAccess(req.user, int(req.params.id, { field: '会话' }));
    const messages = await all('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id', [conv.id]);
    for (const m of messages) {
      m.files = await all(
        `SELECT f.id, f.original_name AS name, f.size, f.mime, f.kind FROM message_files mf
         JOIN files f ON f.id = mf.file_id WHERE mf.message_id = ?`,
        [m.id],
      );
    }
    await run('UPDATE messages SET read_at = ? WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL', [
      now(),
      conv.id,
      req.user.id,
    ]);
    const peerId = peerOf(conv, req.user.id);
    const peer = await get('SELECT id, name, role, student_no FROM users WHERE id = ?', [peerId]);
    res.json({ conversation: conv, peer, messages });
  }),
);

messageRouter.post(
  '/',
  h(async (req, res) => {
    if (req.user.role === 'admin') throw forbidden('管理员不参与私信');
    const peerId = int(req.body.toUserId, { field: '对方' });
    const body = str(req.body.body, { field: '消息内容', min: 1, max: 2000 });
    const fileIds = Array.isArray(req.body.files) ? req.body.files.map((v) => int(v, { field: '附件' })).slice(0, 5) : [];
    if (peerId === Number(req.user.id)) throw bad('不能给自己发私信');
    const peer = await get('SELECT * FROM users WHERE id = ? AND status = ?', [peerId, 'active']);
    if (!peer) throw notFound('对方账号不存在或不可用');

    let courseId = null;
    if (req.user.role === 'student') {
      if (peer.role !== 'teacher') throw forbidden('学生只能给任课老师发私信');
      const ok = await studentHasTeacher(req.user.id, peerId);
      if (!ok) throw forbidden('该老师不是你的任课老师');
      const course = await get(
        `SELECT c.id FROM courses c JOIN course_teachers ct ON ct.course_id = c.id
         JOIN classes cl ON cl.course_id = c.id JOIN class_members cm ON cm.class_id = cl.id
         WHERE ct.teacher_id = ? AND cm.student_id = ?`,
        [peerId, req.user.id],
      );
      courseId = course?.id || null;
    } else if (req.user.role === 'teacher') {
      if (peer.role !== 'student') throw forbidden('老师只能与本课程学生沟通');
      const ok = await studentHasTeacher(peerId, req.user.id);
      if (!ok) throw forbidden('该学生不在你的课程中');
    } else {
      throw forbidden('当前角色不能发送私信');
    }

    const files = [];
    for (const id of fileIds) {
      const file = await get('SELECT * FROM files WHERE id = ? AND owner_id = ?', [id, req.user.id]);
      if (!file) throw notFound('附件不存在');
      files.push(file);
    }

    const conv = await findOrCreateConversation(peer.role === 'student' ? peerId : req.user.id, peer.role === 'teacher' ? peerId : req.user.id, courseId);
    const ts = now();
    const result = await run('INSERT INTO messages (conversation_id, sender_id, body, created_at, read_at) VALUES (?, ?, ?, ?, ?)', [
      conv.id,
      req.user.id,
      body,
      ts,
      null,
    ]);
    for (const file of files) {
      await run('INSERT INTO message_files (message_id, file_id) VALUES (?, ?)', [result.insertId, file.id]);
    }
    await run('UPDATE conversations SET last_message_at = ? WHERE id = ?', [ts, conv.id]);
    await notify(peerId, {
      type: 'message',
      title: `私信来自 ${req.user.name}`,
      body: body.slice(0, 60),
      link: req.user.role === 'student' ? '/teacher/messages' : '/student/messages',
    });
    res.status(201).json({ id: result.insertId, conversationId: conv.id });
  }),
);

messageRouter.post(
  '/conversations',
  h(async (req, res) => {
    if (req.user.role === 'admin') throw forbidden('管理员不参与私信');
    const peerId = int(req.body.peerId, { field: '对方' });
    const peer = await get('SELECT * FROM users WHERE id = ? AND status = ?', [peerId, 'active']);
    if (!peer) throw notFound('对方账号不存在或不可用');
    if (peerId === Number(req.user.id)) throw bad('不能和自己建立会话');

    let courseId = null;
    if (req.user.role === 'student') {
      if (peer.role !== 'teacher') throw forbidden('学生只能与任课老师沟通');
      if (!(await studentHasTeacher(req.user.id, peerId))) throw forbidden('该老师不是你的任课老师');
      const course = await get(
        `SELECT c.id FROM courses c JOIN course_teachers ct ON ct.course_id = c.id
         JOIN classes cl ON cl.course_id = c.id JOIN class_members cm ON cm.class_id = cl.id
         WHERE ct.teacher_id = ? AND cm.student_id = ?`,
        [peerId, req.user.id],
      );
      courseId = course?.id || null;
    } else if (req.user.role === 'teacher') {
      if (peer.role !== 'student') throw forbidden('老师只能与本课程学生沟通');
      if (!(await studentHasTeacher(peerId, req.user.id))) throw forbidden('该学生不在你的课程中');
      const course = await get(
        `SELECT c.id FROM courses c JOIN course_teachers ct ON ct.course_id = c.id
         JOIN classes cl ON cl.course_id = c.id JOIN class_members cm ON cm.class_id = cl.id
         WHERE ct.teacher_id = ? AND cm.student_id = ?`,
        [req.user.id, peerId],
      );
      courseId = course?.id || null;
    } else {
      throw forbidden('当前角色不能发起私信');
    }

    const studentId = req.user.role === 'student' ? req.user.id : peerId;
    const teacherId = req.user.role === 'teacher' ? req.user.id : peerId;
    const conv = await findOrCreateConversation(studentId, teacherId, courseId);
    res.status(201).json({ id: conv.id });
  }),
);

messageRouter.post(
  '/:id/read',
  h(async (req, res) => {
    const conv = await conversationAccess(req.user, int(req.params.id, { field: '会话' }));
    await run('UPDATE messages SET read_at = ? WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL', [
      now(),
      conv.id,
      req.user.id,
    ]);
    res.json({ ok: true });
  }),
);
