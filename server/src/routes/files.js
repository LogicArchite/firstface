import express from 'express';
import fs from 'node:fs';
import { get } from '../db/index.js';
import { forbidden, h, notFound } from '../util/errors.js';
import { int } from '../util/validate.js';
import { authenticate } from '../middleware/auth.js';
import { filePathOf } from '../services/storage.js';

export const fileRouter = express.Router();
fileRouter.use(authenticate);

async function canAccess(user, file) {
  if (user.role === 'admin') return true;
  if (Number(file.owner_id) === Number(user.id)) return true;
  if (user.role === 'teacher') {
    const inTask = await get(
      `SELECT 1 AS ok FROM submission_files sf
       JOIN submission_versions v ON v.id = sf.version_id
       JOIN submissions s ON s.id = v.submission_id
       JOIN tasks t ON t.id = s.task_id
       WHERE sf.file_id = ? AND t.teacher_id = ?`,
      [file.id, user.id],
    );
    if (inTask) return true;
    const inMessage = await get(
      `SELECT 1 AS ok FROM message_files mf
       JOIN messages m ON m.id = mf.message_id
       JOIN conversations c ON c.id = m.conversation_id
       WHERE mf.file_id = ? AND c.teacher_id = ?`,
      [file.id, user.id],
    );
    return Boolean(inMessage);
  }
  const inMessage = await get(
    `SELECT 1 AS ok FROM message_files mf
     JOIN messages m ON m.id = mf.message_id
     JOIN conversations c ON c.id = m.conversation_id
     WHERE mf.file_id = ? AND c.student_id = ?`,
    [file.id, user.id],
  );
  if (inMessage) return true;
  const ownSubmission = await get(
    `SELECT 1 AS ok FROM submission_files sf
     JOIN submission_versions v ON v.id = sf.version_id
     JOIN submissions s ON s.id = v.submission_id
     WHERE sf.file_id = ? AND s.student_id = ?`,
    [file.id, user.id],
  );
  return Boolean(ownSubmission);
}

fileRouter.get(
  '/:id',
  h(async (req, res) => {
    const file = await get('SELECT * FROM files WHERE id = ?', [int(req.params.id, { field: '文件' })]);
    if (!file) throw notFound('文件不存在');
    if (!(await canAccess(req.user, file))) throw forbidden('无权访问该文件');
    const path = filePathOf(file.stored_name);
    if (!fs.existsSync(path)) throw notFound('文件已丢失，请联系管理员');
    const inline = String(req.query.inline || '') === '1' && String(file.mime).startsWith('image/');
    if (inline) {
      res.setHeader('Content-Type', file.mime);
      res.setHeader('Content-Disposition', 'inline');
      return fs.createReadStream(path).pipe(res);
    }
    res.download(path, file.original_name);
  }),
);
