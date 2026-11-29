import express from 'express';
import { all, get, run } from '../db/index.js';
import { h, bad, unauthorized, forbidden, conflict } from '../util/errors.js';
import { str, email as vEmail, phone as vPhone, password as vPassword, oneOf } from '../util/validate.js';
import {
  comparePassword,
  createCaptcha,
  hashPassword,
  readToken,
  setAuthCookie,
  clearAuthCookie,
  signToken,
  verifyCaptcha,
  rateLimit,
} from '../services/auth.js';
import { authenticate, clientIp, requireRole, statusText, userAgent } from '../middleware/auth.js';
import { audit, logLogin, notify } from '../services/logs.js';
import { now } from '../util/time.js';
import { config } from '../config.js';

export const authRouter = express.Router();

export function publicUser(user) {
  if (!user) return null;
  const { password_hash, failed_attempts, locked_until, ...rest } = user;
  return rest;
}

authRouter.get('/captcha', (req, res) => {
  res.json(createCaptcha());
});

authRouter.get(
  '/me',
  authenticate,
  h(async (req, res) => {
    const unread = await get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
    res.json({ user: publicUser(req.user), unreadNotifications: Number(unread?.n || 0) });
  }),
);

authRouter.post(
  '/login',
  h(async (req, res) => {
    const ip = clientIp(req);
    const rl = rateLimit({ key: `login:${ip}`, limit: 30, windowMs: 60 * 1000 });
    if (!rl.allowed) throw bad('尝试过于频繁，请稍后再试');

    const identifier = str(req.body.identifier, { field: '账号', max: 180 });
    const password = str(req.body.password, { field: '密码', max: 72 });
    const role = oneOf(req.body.role, ['admin', 'teacher', 'student'], { field: '登录身份' });
    const ua = userAgent(req);

    if (!verifyCaptcha(req.body.captchaId, req.body.captchaCode)) {
      await logLogin({ identifier, role, ip, ua, success: false, reason: '验证码错误' });
      throw bad('验证码错误或已过期');
    }

    const user = await get('SELECT * FROM users WHERE email = ? OR phone = ?', [identifier.toLowerCase(), identifier]);
    if (!user) {
      await logLogin({ identifier, role, ip, ua, success: false, reason: '账号不存在' });
      throw unauthorized('账号或密码错误');
    }
    if (user.role !== role) {
      await logLogin({ userId: user.id, identifier, role, ip, ua, success: false, reason: `身份不匹配（该账号为${user.role}）` });
      throw forbidden(
        role === 'admin'
          ? '该账号不是管理员，无法从管理员入口登录'
          : `该账号是${user.role === 'admin' ? '管理员' : user.role === 'teacher' ? '老师' : '学生'}账号，请从对应入口登录`,
      );
    }
    if (user.status !== 'active') {
      await logLogin({ userId: user.id, identifier, role, ip, ua, success: false, reason: `账号状态：${user.status}` });
      throw forbidden(`无法登录：${statusText(user.status)}${user.reject_reason ? `（${user.reject_reason}）` : ''}`);
    }
    if (user.locked_until && new Date(String(user.locked_until).replace(' ', 'T')) > new Date()) {
      await logLogin({ userId: user.id, identifier, role, ip, ua, success: false, reason: '账号锁定中' });
      throw forbidden(`登录失败次数过多，账号已锁定至 ${user.locked_until}`);
    }

    const ok = await comparePassword(password, user.password_hash);
    if (!ok) {
      const fails = Number(user.failed_attempts || 0) + 1;
      const lock = fails >= config.limits.loginMaxFail;
      await run('UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?', [
        lock ? 0 : fails,
        lock ? now(config.limits.loginLockMinutes * 60 * 1000) : null,
        now(),
        user.id,
      ]);
      await logLogin({
        userId: user.id,
        identifier,
        role,
        ip,
        ua,
        success: false,
        reason: ok ? '' : `密码错误(${fails}/${config.limits.loginMaxFail})`,
      });
      throw unauthorized(
        lock ? `密码错误次数过多，账号已锁定 ${config.limits.loginLockMinutes} 分钟` : '账号或密码错误',
      );
    }

    await run('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?', [
      now(),
      now(),
      user.id,
    ]);
    await logLogin({ userId: user.id, identifier, role, ip, ua, success: true, reason: null });
    setAuthCookie(res, signToken(user));
    const fresh = await get('SELECT * FROM users WHERE id = ?', [user.id]);
    res.json({ user: publicUser(fresh) });
  }),
);

authRouter.post(
  '/register',
  h(async (req, res) => {
    const ip = clientIp(req);
    if (!rateLimit({ key: `reg:${ip}`, limit: 8, windowMs: 10 * 60 * 1000 }).allowed) {
      throw bad('注册过于频繁，请稍后再试');
    }
    if (!verifyCaptcha(req.body.captchaId, req.body.captchaCode)) throw bad('验证码错误或已过期');

    const role = oneOf(req.body.role, ['teacher', 'student'], { field: '注册身份' });
    const name = str(req.body.name, { field: '姓名', min: 2, max: 32 });
    const mail = vEmail(req.body.email, { required: false });
    const tel = vPhone(req.body.phone, { required: false });
    if (!mail && !tel) throw bad('邮箱和手机号至少填写一项');
    let studentNo = null;
    if (role === 'student') {
      studentNo = str(req.body.studentNo, { field: '学号', min: 2, max: 32 });
    }
    const pwd = vPassword(req.body.password);

    if (mail) {
      const exists = await get('SELECT id FROM users WHERE email = ?', [mail]);
      if (exists) throw conflict('该邮箱已被注册');
    }
    if (tel) {
      const exists = await get('SELECT id FROM users WHERE phone = ?', [tel]);
      if (exists) throw conflict('该手机号已被注册');
    }
    if (studentNo) {
      const exists = await get('SELECT id FROM users WHERE student_no = ?', [studentNo]);
      if (exists) throw conflict('该学号已被注册');
    }

    const ts = now();
    const result = await run(
      `INSERT INTO users (role, name, email, phone, student_no, password_hash, status, reject_reason, wechat_openid,
        failed_attempts, locked_until, last_login_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [role, name, mail, tel, studentNo, await hashPassword(pwd), 'pending', null, null, 0, null, null, ts, ts],
    );
    const admins = await all("SELECT id FROM users WHERE role = 'admin' AND status = 'active'");
    await notify(
      admins.map((a) => a.id),
      {
        type: 'account_review',
        title: `新注册待审核：${name}（${role === 'teacher' ? '老师' : '学生'}）`,
        body: '请到「用户管理」审核通过后该账号才能登录。',
        link: '/admin/users?status=pending',
      },
    );
    await audit({ id: null, role }, 'account.register', { targetType: 'user', targetId: result.insertId, ip });
    res.status(201).json({ ok: true, message: '注册成功，请等待管理员审核通过后登录' });
  }),
);

authRouter.post(
  '/logout',
  h(async (req, res) => {
    clearAuthCookie(res);
    res.json({ ok: true });
  }),
);

authRouter.post(
  '/password',
  authenticate,
  h(async (req, res) => {
    const oldPwd = str(req.body.oldPassword, { field: '原密码' });
    const newPwd = vPassword(req.body.newPassword);
    const ok = await comparePassword(oldPwd, req.user.password_hash);
    if (!ok) throw bad('原密码不正确');
    await run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [await hashPassword(newPwd), now(), req.user.id]);
    await audit(req.user, 'account.change_password', { targetType: 'user', targetId: req.user.id, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

/* 管理员创建账号时复用的小工具 */
export async function createUserRecord({ role, name, email, phone, studentNo, password, status = 'active' }) {
  const ts = now();
  const res = await run(
    `INSERT INTO users (role, name, email, phone, student_no, password_hash, status, reject_reason, wechat_openid,
      failed_attempts, locked_until, last_login_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [role, name, email, phone, studentNo || null, await hashPassword(password), status, null, null, 0, null, null, ts, ts],
  );
  return res.insertId;
}
