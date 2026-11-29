import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { all, get, run } from '../db/index.js';
import { bad, conflict, forbidden, h, notFound, unauthorized } from '../util/errors.js';
import { str, int, bool } from '../util/validate.js';
import { optionalAuth, clientIp } from '../middleware/auth.js';
import { now } from '../util/time.js';
import { config, ALLOWED_GROUPS } from '../config.js';
import { randomToken } from '../services/auth.js';
import { readH5Ticket } from '../services/h5.js';
import { isStudentInTask } from '../services/access.js';
import {
  assertAllowed,
  assemble,
  commitFile,
  countChunks,
  extOf,
  guessMime,
  prepareChunkDir,
  readHead,
  removeChunkDir,
  sha256File,
  sniff,
  writeChunk,
} from '../services/storage.js';

export const uploadRouter = express.Router();

/** 允许已登录用户，或用扫码票据（H5）上传 */
async function resolveActor(req) {
  if (req.user) return { kind: 'user', userId: req.user.id, taskId: null };
  const ticket = req.get('x-h5-ticket') || req.query.ticket;
  const payload = readH5Ticket(ticket);
  if (!payload) throw unauthorized('上传凭据无效或已过期，请重新扫码');
  const tokenRow = await get('SELECT * FROM collect_tokens WHERE id = ?', [payload.t]);
  if (!tokenRow || Number(tokenRow.revoked) === 1) throw forbidden('该收集二维码已被作废');
  return { kind: 'h5', userId: payload.s, taskId: payload.k, tokenId: payload.t, tokenRow };
}

async function taskForUpload(actor, bodyTaskId) {
  const taskId = actor.kind === 'h5' ? actor.taskId : bodyTaskId ? int(bodyTaskId, { field: '任务' }) : null;
  if (!taskId) return null;
  const task = await get('SELECT * FROM tasks WHERE id = ?', [taskId]);
  if (!task) throw notFound('任务不存在');
  if (actor.kind === 'h5' && !(await isStudentInTask(task, actor.userId))) {
    throw forbidden('你不在本任务的应交名单中');
  }
  return task;
}

uploadRouter.post(
  '/init',
  optionalAuth,
  h(async (req, res) => {
    const actor = await resolveActor(req);
    const name = str(req.body.name, { field: '文件名', min: 1, max: 240 });
    const size = int(req.body.size, { field: '文件大小', min: 1, max: config.limits.maxFileMB * 1024 * 1024 });
    const mime = str(req.body.mime, { field: '文件类型', max: 120, required: false }) || guessMime(name);
    const task = await taskForUpload(actor, req.body.taskId);
    const maxMB = task ? Number(task.max_size_mb) : config.limits.maxFileMB;
    if (size > maxMB * 1024 * 1024) throw bad(`文件超过 ${maxMB}MB 上限`);

    const wantedSha = req.body.sha256 ? str(req.body.sha256, { field: '文件校验值', min: 64, max: 64 }) : null;
    if (wantedSha) {
      const exist = await get('SELECT * FROM files WHERE sha256 = ?', [wantedSha.toLowerCase()]);
      if (exist && fs.existsSync(path.join(config.storage.filesDir, exist.stored_name))) {
        const real = sniff(await readHead(path.join(config.storage.filesDir, exist.stored_name), 16));
        const kind = real?.kind || exist.kind;
        if (task && !String(task.allowed_types).split(',').includes(kind)) throw bad('任务不允许该类型文件');
        const ts = now();
        const created = await run(
          `INSERT INTO files (owner_id, original_name, stored_name, mime, size, sha256, kind, source, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [actor.userId, name, exist.stored_name, real?.mime || exist.mime, exist.size, exist.sha256, kind, actor.kind === 'h5' ? 'h5' : 'web', ts],
        );
        return res.json({
          instant: true,
          file: { id: created.insertId, name, size: Number(exist.size), mime: real?.mime || exist.mime, kind },
        });
      }
    }

    const uid = randomToken(16);
    const chunkSize = config.limits.chunkSize;
    const totalChunks = Math.ceil(size / chunkSize);
    await prepareChunkDir(uid);
    await run(
      `INSERT INTO uploads (uid, owner_id, task_id, filename, mime, size, sha256, chunk_size, total_chunks,
        received_chunks, status, file_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid, actor.userId, task?.id || null, name, mime, size, wantedSha, chunkSize, totalChunks, 0, 'open', null, now(), now()],
    );
    res.status(201).json({ instant: false, uploadId: uid, chunkSize, totalChunks, received: 0 });
  }),
);

uploadRouter.put(
  '/:uid/chunk/:index',
  optionalAuth,
  express.raw({ type: () => true, limit: '16mb' }),
  h(async (req, res) => {
    const actor = await resolveActor(req);
    const upload = await get('SELECT * FROM uploads WHERE uid = ?', [str(req.params.uid, { field: '上传会话', max: 64 })]);
    if (!upload) throw notFound('上传会话不存在');
    if (upload.owner_id && Number(upload.owner_id) !== Number(actor.userId)) throw forbidden('不能向他人上传会话写入数据');
    if (upload.status !== 'open') throw conflict('该上传已完成');
    const index = int(req.params.index, { field: '分片序号', min: 0, max: upload.total_chunks - 1 });
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || !buf.length) throw bad('分片内容为空');
    if (buf.length > upload.chunk_size + 1024) throw bad('分片超过预期大小');
    await writeChunk(upload.uid, index, buf);
    const received = await countChunks(upload.uid);
    await run('UPDATE uploads SET received_chunks = ?, updated_at = ? WHERE id = ?', [received, now(), upload.id]);
    res.json({ ok: true, index, received, totalChunks: Number(upload.total_chunks) });
  }),
);

uploadRouter.get(
  '/:uid/status',
  optionalAuth,
  h(async (req, res) => {
    const upload = await get('SELECT * FROM uploads WHERE uid = ?', [req.params.uid]);
    if (!upload) throw notFound('上传会话不存在');
    const received = await countChunks(upload.uid);
    res.json({
      uploadId: upload.uid,
      received,
      totalChunks: Number(upload.total_chunks),
      chunkSize: Number(upload.chunk_size),
      status: upload.status,
      fileId: upload.file_id,
    });
  }),
);

uploadRouter.post(
  '/:uid/complete',
  optionalAuth,
  h(async (req, res) => {
    const actor = await resolveActor(req);
    const upload = await get('SELECT * FROM uploads WHERE uid = ?', [str(req.params.uid, { field: '上传会话', max: 64 })]);
    if (!upload) throw notFound('上传会话不存在');
    if (upload.owner_id && Number(upload.owner_id) !== Number(actor.userId)) throw forbidden('不能操作他人的上传');
    if (upload.status === 'done' && upload.file_id) {
      const file = await get('SELECT * FROM files WHERE id = ?', [upload.file_id]);
      return res.json({ file: { id: file.id, name: file.original_name, size: Number(file.size), mime: file.mime, kind: file.kind } });
    }
    const received = await countChunks(upload.uid);
    if (received < Number(upload.total_chunks)) {
      throw bad(`分片不完整（已收到 ${received}/${upload.total_chunks}）`);
    }

    const task = await taskForUpload(actor, upload.task_id);
    const assembled = await assemble(upload.uid, Number(upload.total_chunks));
    const head = await readHead(assembled.path, 16);
    const real = sniff(head);
    const ext = extOf(upload.filename);
    const textLike = ['.txt', '.md', '.csv'].includes(ext);
    const resolved = real || (textLike ? { kind: 'file', mime: 'text/plain' } : null);
    if (!resolved) {
      await removeChunkDir(upload.uid);
      throw bad('无法识别的文件类型（可能被改过后缀），请上传原始文件');
    }
    const taskAllowed = task ? String(task.allowed_types).split(',') : ALLOWED_GROUPS;
    let checked;
    try {
      checked = assertAllowed({
        name: upload.filename,
        real: resolved,
        allowedTypes: taskAllowed.join(','),
        maxSizeMB: task ? Number(task.max_size_mb) : config.limits.maxFileMB,
        size: assembled.size,
      });
    } catch (err) {
      await removeChunkDir(upload.uid);
      throw err;
    }

    const declaredSha = req.body?.sha256 || upload.sha256;
    if (declaredSha && String(declaredSha).toLowerCase() !== assembled.sha256) {
      await removeChunkDir(upload.uid);
      throw bad('文件校验失败（内容与声明不一致），请重试');
    }
    if (!declaredSha) {
      const check = await sha256File(assembled.path);
      if (check !== assembled.sha256) throw bad('文件校验失败，请重试');
    }

    const stored = await commitFile(assembled.path, assembled.sha256, checked.mime);
    await removeChunkDir(upload.uid);
    const ts = now();
    const created = await run(
      `INSERT INTO files (owner_id, original_name, stored_name, mime, size, sha256, kind, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [actor.userId, upload.filename, stored, checked.mime, assembled.size, assembled.sha256, checked.kind, actor.kind === 'h5' ? 'h5' : 'web', ts],
    );
    await run('UPDATE uploads SET status = ?, file_id = ?, sha256 = ?, size = ?, received_chunks = ?, updated_at = ? WHERE id = ?', [
      'done',
      created.insertId,
      assembled.sha256,
      assembled.size,
      Number(upload.total_chunks),
      ts,
      upload.id,
    ]);
    res.json({
      file: { id: created.insertId, name: upload.filename, size: assembled.size, mime: checked.mime, kind: checked.kind, sha256: assembled.sha256 },
    });
  }),
);
