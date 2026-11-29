import { run } from '../db/index.js';
import { now } from '../util/time.js';

/** 站内通知 */
export async function notify(userIds, { type, title, body = null, link = null }) {
  const list = Array.isArray(userIds) ? userIds.filter(Boolean) : [userIds].filter(Boolean);
  if (!list.length) return;
  const ts = now();
  for (const uid of list) {
    await run(
      'INSERT INTO notifications (user_id, type, title, body, link, read_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [uid, type, String(title).slice(0, 180), body ? String(body).slice(0, 480) : null, link, null, ts],
    );
  }
}

/** 关键操作审计 */
export async function audit(actor, action, { targetType = null, targetId = null, detail = null, ip = null } = {}) {
  await run(
    'INSERT INTO audit_logs (actor_id, actor_role, action, target_type, target_id, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [actor?.id ?? null, actor?.role ?? null, action, targetType, targetId, detail ? JSON.stringify(detail).slice(0, 4000) : null, ip, now()],
  );
}

export async function logLogin({ userId, identifier, role, ip, ua, success, reason }) {
  await run(
    'INSERT INTO login_logs (user_id, identifier, role, ip, user_agent, success, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [userId ?? null, String(identifier).slice(0, 180), role ?? null, ip, ua, success ? 1 : 0, reason ?? null, now()],
  );
}
