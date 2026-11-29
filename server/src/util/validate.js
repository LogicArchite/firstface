import { bad } from './errors.js';

export function str(value, { field = '参数', min = 0, max = Infinity, required = true, trim = true } = {}) {
  let v = value;
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') v = String(v);
  if (trim) v = v.trim();
  if (required && !v) throw bad(`${field}不能为空`);
  if (v.length < min) throw bad(`${field}至少 ${min} 个字符`);
  if (v.length > max) throw bad(`${field}最多 ${max} 个字符`);
  return v;
}

export function email(value, { required = true } = {}) {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v) {
    if (required) throw bad('邮箱不能为空');
    return null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw bad('邮箱格式不正确');
  if (v.length > 180) throw bad('邮箱过长');
  return v;
}

export function phone(value, { required = true } = {}) {
  const v = String(value ?? '').replace(/[\s-]/g, '');
  if (!v) {
    if (required) throw bad('手机号不能为空');
    return null;
  }
  if (!/^1[3-9]\d{9}$/.test(v)) throw bad('手机号格式不正确');
  return v;
}

export function int(value, { field = '参数', min = -Infinity, max = Infinity, fallback = undefined } = {}) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    throw bad(`${field}不能为空`);
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw bad(`${field}必须是数字`);
  const i = Math.trunc(n);
  if (i < min || i > max) throw bad(`${field}超出允许范围`);
  return i;
}

export function bool(value) {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on';
}

export function oneOf(value, list, { field = '参数', fallback = undefined } = {}) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    throw bad(`${field}不能为空`);
  }
  if (!list.includes(value)) throw bad(`${field}取值不合法`);
  return value;
}

export function password(value) {
  const v = String(value ?? '');
  if (v.length < 8) throw bad('密码至少 8 位');
  if (v.length > 72) throw bad('密码最多 72 位');
  if (!/[a-zA-Z]/.test(v) || !/\d/.test(v)) throw bad('密码需同时包含字母和数字');
  return v;
}

export function datetime(value, { field = '时间', required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (!required) return null;
    throw bad(`${field}不能为空`);
  }
  const s = String(value).replace('T', ' ').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) throw bad(`${field}格式应为 YYYY-MM-DD HH:mm`);
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 23), +(m[5] || 59), +(m[6] || 59));
  if (Number.isNaN(d.getTime())) throw bad(`${field}不合法`);
  if (+m[1] < 2000 || +m[1] > 2100) throw bad(`${field}年份不合法`);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}
