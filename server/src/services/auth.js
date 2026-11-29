import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const hashPassword = (plain) => bcrypt.hash(plain, 10);
export const comparePassword = (plain, hash) => bcrypt.compare(plain, hash);

export function signToken(user) {
  return jwt.sign({ uid: user.id, role: user.role }, config.jwt.secret, { expiresIn: config.jwt.expiresIn });
}

export function readToken(token) {
  try {
    return jwt.verify(token, config.jwt.secret);
  } catch {
    return null;
  }
}

export function setAuthCookie(res, token) {
  res.cookie(config.jwt.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(config.jwt.cookieName, { path: '/' });
}

/* ---------------- 图形验证码（SVG，无第三方依赖） ---------------- */
const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const usedCaptcha = new Map();

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', config.jwt.secret).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function unsign(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const idx = token.lastIndexOf('.');
  const body = token.slice(0, idx);
  const mac = token.slice(idx + 1);
  const expect = crypto.createHmac('sha256', config.jwt.secret).update(body).digest('base64url');
  if (!mac || mac.length !== expect.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function captchaSvg(code) {
  const glyphs = code
    .split('')
    .map((ch, i) => {
      const x = 12 + i * 25 + Math.random() * 4;
      const y = 28 + (Math.random() * 6 - 3);
      const rot = Math.floor(Math.random() * 34) - 17;
      const size = 22 + Math.floor(Math.random() * 6);
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="Georgia, serif" font-size="${size}" font-weight="700" fill="#111827" transform="rotate(${rot} ${x.toFixed(1)} ${y.toFixed(1)})">${ch}</text>`;
    })
    .join('');
  const lines = Array.from({ length: 4 })
    .map(() => {
      const x1 = (Math.random() * 120).toFixed(1);
      const y1 = (Math.random() * 40).toFixed(1);
      const x2 = (Math.random() * 120).toFixed(1);
      const y2 = (Math.random() * 40).toFixed(1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#9ca3af" stroke-width="1"/>`;
    })
    .join('');
  const dots = Array.from({ length: 26 })
    .map(() => `<circle cx="${(Math.random() * 120).toFixed(1)}" cy="${(Math.random() * 40).toFixed(1)}" r="0.9" fill="#d4d4d8"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40"><rect width="120" height="40" fill="#f4f4f5"/>${dots}${lines}${glyphs}</svg>`;
}

export function createCaptcha() {
  const code = Array.from({ length: 4 }, () => CAPTCHA_CHARS[Math.floor(Math.random() * CAPTCHA_CHARS.length)]).join('');
  const svg = captchaSvg(code);
  const id = sign({ a: code, e: Date.now() + 10 * 60 * 1000 });
  return { id, image: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` };
}

export function verifyCaptcha(id, answer) {
  const payload = unsign(id);
  if (!payload || typeof payload.a !== 'string') return false;
  if (!payload.e || payload.e < Date.now()) return false;
  if (usedCaptcha.has(id)) return false;
  const ok = String(answer ?? '').trim().toUpperCase() === payload.a;
  if (ok) {
    usedCaptcha.set(id, Date.now());
    if (usedCaptcha.size > 5000) {
      const cutoff = Date.now() - 20 * 60 * 1000;
      for (const [key, ts] of usedCaptcha) if (ts < cutoff) usedCaptcha.delete(key);
    }
  }
  return ok;
}

/* ---------------- 内存限流 ---------------- */
const buckets = new Map();

export function rateLimit({ key, limit, windowMs }) {
  const nowTs = Date.now();
  const list = (buckets.get(key) || []).filter((t) => nowTs - t < windowMs);
  list.push(nowTs);
  buckets.set(key, list);
  if (buckets.size > 20000) {
    for (const [k, arr] of buckets) {
      if (!arr.some((t) => nowTs - t < windowMs)) buckets.delete(k);
    }
  }
  return { allowed: list.length <= limit, count: list.length };
}

export function randomToken(bytes = 20) {
  return crypto.randomBytes(bytes).toString('hex');
}
