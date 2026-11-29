import express from 'express';
import { all, get, run } from '../db/index.js';
import { h } from '../util/errors.js';
import { int } from '../util/validate.js';
import { authenticate } from '../middleware/auth.js';
import { now } from '../util/time.js';

export const notificationRouter = express.Router();
notificationRouter.use(authenticate);

notificationRouter.get(
  '/',
  h(async (req, res) => {
    const rows = await all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC', [req.user.id]);
    res.json({ notifications: rows.slice(0, 100), unread: rows.filter((r) => !r.read_at).length, total: rows.length });
  }),
);

notificationRouter.post(
  '/read',
  h(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map((v) => int(v, { field: '通知' })) : [];
    if (ids.length) {
      for (const id of ids) {
        await run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', [now(), id, req.user.id]);
      }
    } else {
      await run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [now(), req.user.id]);
    }
    const unread = await get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
    res.json({ ok: true, unread: Number(unread?.n || 0) });
  }),
);
