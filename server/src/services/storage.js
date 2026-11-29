import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, ALLOWED_MIME } from '../config.js';
import { bad } from '../util/errors.js';

export const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
  'video/x-msvideo': '.avi',
  'video/x-matroska': '.mkv',
  'application/pdf': '.pdf',
};

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.heic': 'image/heic',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.avi': 'video/x-msvideo',
  '.mkv': 'video/x-matroska',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
  '.md': 'text/plain',
  '.csv': 'text/plain',
  '.zip': 'application/zip',
  '.rar': 'application/octet-stream',
  '.7z': 'application/octet-stream',
};

export function extOf(name) {
  return path.extname(String(name || '')).toLowerCase();
}

export function guessMime(name, fallback = 'application/octet-stream') {
  return MIME_BY_EXT[extOf(name)] || fallback;
}

/** 根据文件头（魔数）判断真实类型，防止改后缀伪装 */
export function sniff(head) {
  const b = head;
  const hex = b.toString('hex', 0, Math.min(b.length, 16));
  if (hex.startsWith('ffd8ff')) return { kind: 'image', mime: 'image/jpeg' };
  if (hex.startsWith('89504e47')) return { kind: 'image', mime: 'image/png' };
  if (hex.startsWith('47494638')) return { kind: 'image', mime: 'image/gif' };
  if (hex.startsWith('52494646') && b.toString('ascii', 8, 12) === 'WEBP') return { kind: 'image', mime: 'image/webp' };
  if (hex.startsWith('424d')) return { kind: 'image', mime: 'image/bmp' };
  if (b.toString('ascii', 4, 8) === 'ftyp') {
    const brand = b.toString('ascii', 8, 12);
    if (/qt/.test(brand)) return { kind: 'video', mime: 'video/quicktime' };
    return { kind: 'video', mime: 'video/mp4' };
  }
  if (hex.startsWith('1a45dfa3')) return { kind: 'video', mime: 'video/webm' };
  if (b.toString('ascii', 0, 4) === '%PDF') return { kind: 'file', mime: 'application/pdf' };
  if (hex.startsWith('504b0304') || hex.startsWith('504b0506')) return { kind: 'file', mime: 'application/zip' };
  if (hex.startsWith('d0cf11e0')) return { kind: 'file', mime: 'application/octet-stream' };
  if (hex.startsWith('25504446')) return { kind: 'file', mime: 'application/pdf' };
  return null;
}

export function assertAllowed({ requestedKind, name, real, allowedTypes, maxSizeMB, size }) {
  const groups = String(allowedTypes || '').split(',').map((s) => s.trim()).filter(Boolean);
  const mime = real?.mime || guessMime(name);
  const kind = real?.kind || (groups.includes('video') ? 'file' : 'file');
  const okKind = groups.includes(kind) || (kind === 'file' && groups.includes('file'));
  if (!okKind) throw bad(`任务不允许上传该类型（${kind === 'image' ? '图片' : kind === 'video' ? '视频' : '文件'}）`);
  const allowedMimes = groups.flatMap((g) => ALLOWED_MIME[g] || []);
  if (!allowedMimes.includes(mime) && mime !== 'application/octet-stream') {
    throw bad(`不支持的文件格式：${mime}`);
  }
  if (size > maxSizeMB * 1024 * 1024) throw bad(`文件超过 ${maxSizeMB}MB 上限`);
  return { kind, mime };
}

export function chunkDir(uid) {
  return path.join(config.storage.chunksDir, uid);
}

export async function prepareChunkDir(uid) {
  const dir = chunkDir(uid);
  await fsp.mkdir(dir, { recursive: true });
  return dir;
}

export async function countChunks(uid) {
  try {
    const files = await fsp.readdir(chunkDir(uid));
    return files.filter((f) => f.endsWith('.part')).length;
  } catch {
    return 0;
  }
}

export async function writeChunk(uid, index, buffer) {
  const dir = await prepareChunkDir(uid);
  await fsp.writeFile(path.join(dir, `${String(index).padStart(6, '0')}.part`), buffer);
}

export async function removeChunkDir(uid) {
  await fsp.rm(chunkDir(uid), { recursive: true, force: true });
}

/** 合并分片并落盘，返回 sha256/大小 */
export async function assemble(uid, totalChunks, onProgress = null) {
  const dir = chunkDir(uid);
  const outPath = path.join(config.storage.uploadDir, `${uid}.assembling`);
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(outPath);
  let written = 0;
  for (let i = 0; i < totalChunks; i += 1) {
    const part = path.join(dir, `${String(i).padStart(6, '0')}.part`);
    if (!fs.existsSync(part)) {
      out.close();
      await fsp.rm(outPath, { force: true });
      throw bad(`缺少分片 ${i + 1}/${totalChunks}，请重新上传该分片`);
    }
    const buf = await fsp.readFile(part);
    hash.update(buf);
    written += buf.length;
    if (!out.write(buf)) await new Promise((resolve) => out.once('drain', resolve));
    if (onProgress) onProgress(i + 1, totalChunks);
  }
  await new Promise((resolve, reject) => {
    out.end((err) => (err ? reject(err) : resolve()));
  });
  return { path: outPath, sha256: hash.digest('hex'), size: written };
}

/** 把合并后的临时文件移动到内容寻址目录，返回 stored_name */
export async function commitFile(tmpPath, sha256, mime) {
  const ext = EXT_BY_MIME[mime] || path.extname(tmpPath) || '.bin';
  const stored = `${sha256}${ext === '.assembling' ? '.bin' : ext}`;
  const target = path.join(config.storage.filesDir, stored);
  if (fs.existsSync(target)) {
    await fsp.rm(tmpPath, { force: true });
  } else {
    await fsp.rename(tmpPath, target);
  }
  return stored;
}

export function filePathOf(storedName) {
  return path.join(config.storage.filesDir, storedName);
}

export async function readHead(filePath, bytes = 16) {
  const handle = await fsp.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

export async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (d) => hash.update(d));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export function humanSize(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
