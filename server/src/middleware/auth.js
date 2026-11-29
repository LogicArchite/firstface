import { config } from '../config.js';
import { get } from '../db/index.js';
import { readToken } from '../services/auth.js';
import { forbidden, unauthorized } from '../util/errors.js';

const STATUS_TEXT = {
  pending: '账号待管理员审核通过',
  disabled: '账号已被停用',
  rejected: '注册申请已被驳回',
  active: '正常',
};

export const statusText = (status) => STATUS_TEXT[status] || status;

function extractToken(req) {
  const fromCookie = req.cookies?.[config.jwt.cookieName];
  if (fromCookie) return fromCookie;
  const header = req.get('authorization') || '';
  const m = header.match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}

export async function optionalAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) return next();
    const payload = readToken(token);
    if (!payload) return next();
    const user = await get('SELECT * FROM users WHERE id = ?', [payload.uid]);
    if (user && user.status === 'active') req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export async function authenticate(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) throw unauthorized();
    const payload = readToken(token);
    if (!payload) throw unauthorized('登录已过期，请重新登录');
    const user = await get('SELECT * FROM users WHERE id = ?', [payload.uid]);
    if (!user) throw unauthorized('账号不存在，请重新登录');
    if (user.status !== 'active') throw forbidden(`无法访问：${statusText(user.status)}`);
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden('当前角色无权访问该接口'));
    next();
  };
}

export function clientIp(req) {
  const fwd = req.get('x-forwarded-for');
  const ip = fwd ? fwd.split(',')[0].trim() : req.ip || req.socket?.remoteAddress || '';
  return String(ip).replace(/^::ffff:/, '').slice(0, 60);
}

export function userAgent(req) {
  return String(req.get('user-agent') || '').slice(0, 250);
}
