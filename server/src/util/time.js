const pad = (n) => String(n).padStart(2, '0');

/** 统一时间格式 'YYYY-MM-DD HH:mm:ss'（本地时区），两种数据库驱动行为一致 */
export function fmt(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function now(offsetMs = 0) {
  return fmt(new Date(Date.now() + offsetMs));
}

export function addMinutes(minutes) {
  return now(minutes * 60 * 1000);
}

export function addDays(days) {
  return now(days * 24 * 60 * 60 * 1000);
}

export function toMs(value) {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  const s = String(value).replace('T', ' ').replace('Z', '');
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ ](\d{2}):(\d{2}):(\d{2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function isPast(value) {
  const ms = toMs(value);
  return ms > 0 && ms < Date.now();
}

export function dateOnly(value) {
  return value ? fmt(value).slice(0, 10) : '';
}

/** 生成最近 N 天的日期数组（含今天） */
export function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86400000);
    out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  }
  return out;
}

export function relative(value) {
  const ms = toMs(value);
  if (!ms) return '';
  const diff = Date.now() - ms;
  if (diff < 0) return '未到';
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} 天前`;
  return String(value).slice(0, 10);
}
