import crypto from 'node:crypto';
import { config } from '../config.js';

function sign(body) {
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  const mac = crypto.createHmac('sha256', config.jwt.secret).update(`h5:${payload}`).digest('base64url');
  return `${payload}.${mac}`;
}

function unsign(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const idx = token.lastIndexOf('.');
  const payload = token.slice(0, idx);
  const mac = token.slice(idx + 1);
  const expect = crypto.createHmac('sha256', config.jwt.secret).update(`h5:${payload}`).digest('base64url');
  if (!mac || mac.length !== expect.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/** 扫码身份校验通过后签发的短期凭据（仅用于本次上传/提交） */
export function issueH5Ticket({ tokenId, taskId, studentId, minutes = 90 }) {
  return sign({ t: tokenId, k: taskId, s: studentId, e: Date.now() + minutes * 60 * 1000 });
}

export function readH5Ticket(ticket) {
  const payload = unsign(ticket);
  if (!payload || !payload.e || payload.e < Date.now()) return null;
  return payload;
}
