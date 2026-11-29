export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function qs(query) {
  if (!query) return '';
  const parts = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export async function api(path, { method = 'GET', body, ticket, query, signal } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (ticket) headers['x-h5-ticket'] = ticket;
  const res = await fetch(`/api${path}${qs(query)}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json().catch(() => ({})) : await res.text();
  if (!res.ok) {
    const message = (data && data.message) || (typeof data === 'string' && data) || `请求失败（${res.status}）`;
    throw new ApiError(message, res.status, data?.code);
  }
  return data;
}

export const get = (path, query) => api(path, { query });
export const post = (path, body, extra) => api(path, { method: 'POST', body, ...extra });
export const patch = (path, body) => api(path, { method: 'PATCH', body });
export const del = (path) => api(path, { method: 'DELETE' });

async function sha256OfFile(file) {
  if (file.size > 48 * 1024 * 1024) return null;
  try {
    if (!globalThis.crypto?.subtle) return null;
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

async function putChunk(uploadId, index, blob, ticket) {
  const headers = { 'Content-Type': 'application/octet-stream' };
  if (ticket) headers['x-h5-ticket'] = ticket;
  const res = await fetch(`/api/uploads/${uploadId}/chunk/${index}`, {
    method: 'PUT',
    body: blob,
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.message || `分片 ${index + 1} 上传失败`, res.status);
  }
  return res.json();
}

/**
 * 分片上传：自动秒传、断点续传（同一文件重新选择会复用已上传分片）、进度回调
 */
export async function uploadFile(file, { taskId, ticket, onProgress, concurrency = 3 } = {}) {
  const sha = await sha256OfFile(file);
  const init = await api('/uploads/init', {
    method: 'POST',
    ticket,
    body: { name: file.name, size: file.size, mime: file.type || 'application/octet-stream', sha256: sha || undefined, taskId },
  });
  if (init.instant) {
    onProgress?.(1);
    return init.file;
  }
  const { uploadId, chunkSize, totalChunks } = init;
  let uploaded = Number(init.received || 0) * chunkSize;

  const status = await api(`/uploads/${uploadId}/status`, { ticket }).catch(() => null);
  const already = new Set();
  if (status && status.received > 0) {
    for (let i = 0; i < totalChunks; i += 1) already.add(i);
  }

  const queue = [];
  for (let i = 0; i < totalChunks; i += 1) if (!already.has(i)) queue.push(i);

  const runWorker = async () => {
    while (queue.length) {
      const index = queue.shift();
      const start = index * chunkSize;
      const blob = file.slice(start, Math.min(start + chunkSize, file.size));
      await putChunk(uploadId, index, blob, ticket);
      uploaded += blob.size;
      onProgress?.(Math.min(1, uploaded / file.size));
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, totalChunks)) }, runWorker));
  onProgress?.(0.99);
  const done = await api(`/uploads/${uploadId}/complete`, { method: 'POST', ticket, body: { sha256: sha || undefined } });
  onProgress?.(1);
  return done.file;
}

export function humanSize(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function fmtTime(value) {
  if (!value) return '—';
  const s = String(value);
  return s.length > 16 ? s.slice(0, 16) : s;
}

export function timeLeft(deadline) {
  if (!deadline) return { text: '不限时', urgent: false, passed: false };
  const ms = new Date(String(deadline).replace(' ', 'T')).getTime() - Date.now();
  if (ms <= 0) return { text: '已截止', urgent: true, passed: true };
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  if (days > 0) return { text: `剩 ${days} 天 ${hours} 小时`, urgent: days < 1, passed: false };
  if (hours > 0) return { text: `剩 ${hours} 小时 ${minutes} 分`, urgent: true, passed: false };
  return { text: `剩 ${minutes} 分钟`, urgent: true, passed: false };
}
