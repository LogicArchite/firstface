import 'dotenv/config';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const env = process.env;

function lanIp() {
  const nets = os.networkInterfaces();
  const virtual = /vmware|virtualbox|hyper-?v|vethernet|tap|tun|loopback|bluetooth|docker|wsl/i;
  const rows = [];
  for (const [name, list] of Object.entries(nets)) {
    for (const net of list || []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      if (net.address.startsWith('169.254.')) continue; // APIPA 链路本地地址，手机扫不到
      const isVirtual = virtual.test(name);
      const rank = isVirtual ? 3 : net.address.startsWith('192.168.') ? 0 : net.address.startsWith('10.') ? 1 : 2;
      rows.push({ address: net.address, rank });
    }
  }
  rows.sort((a, b) => a.rank - b.rank);
  return rows[0]?.address || '127.0.0.1';
}

const port = Number(env.PORT || 4000);
// 放在 IIS / Nginx 反代后面时，设 HOST=127.0.0.1 只允许本机回源，更安全
const host = env.HOST || '0.0.0.0';
const lan = lanIp();
const publicUrl = (env.PUBLIC_URL || `http://${lan}:${port}`).replace(/\/$/, '');

const dbClient = (env.DB_CLIENT || 'sqlite').toLowerCase();
const uploadDir = env.UPLOAD_DIR ? path.resolve(env.UPLOAD_DIR) : path.join(rootDir, 'storage');

/**
 * 实时计算对外地址：
 * 服务是开机自启的，启动那一刻 WiFi 可能还没连上，启动时探测到的 IP 会过期。
 * 生成二维码时调用这个函数，拿到的就是"此刻"的局域网地址。
 */
export function lanPublicUrl() {
  if (env.PUBLIC_URL) return String(env.PUBLIC_URL).replace(/\/$/, '');
  return `http://${lanIp()}:${port}`;
}

for (const dir of [uploadDir, path.join(uploadDir, 'files'), path.join(uploadDir, 'chunks')]) {
  fs.mkdirSync(dir, { recursive: true });
}

export const config = {
  rootDir,
  isProd: env.NODE_ENV === 'production',
  port,
  host,
  publicUrl,
  lanIp: lan,
  jwt: {
    secret: env.JWT_SECRET || 'dev-only-insecure-secret-change-me',
    expiresIn: env.JWT_EXPIRES_IN || '7d',
    cookieName: 'hw_token',
  },
  db: {
    client: dbClient === 'mssql' || dbClient === 'sqlserver' ? 'mssql' : dbClient === 'sqlite' ? 'sqlite' : 'auto',
    server: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 1433),
    user: env.DB_USER || 'hw_app',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'homework_system',
    encrypt: String(env.DB_ENCRYPT || 'false') === 'true',
    sqliteFile: env.SQLITE_FILE ? path.resolve(env.SQLITE_FILE) : path.join(rootDir, 'storage', 'dev.sqlite'),
  },
  storage: {
    uploadDir,
    filesDir: path.join(uploadDir, 'files'),
    chunksDir: path.join(uploadDir, 'chunks'),
  },
  limits: {
    maxFileMB: Number(env.MAX_FILE_MB || 2048),
    chunkSize: Number(env.CHUNK_SIZE || 2 * 1024 * 1024),
    loginMaxFail: Number(env.LOGIN_MAX_FAIL || 5),
    loginLockMinutes: Number(env.LOGIN_LOCK_MINUTES || 15),
    jsonBodyLimit: '2mb',
  },
  paths: {
    webDist: path.join(rootDir, 'web', 'dist'),
    uploads: uploadDir,
  },
};

export const ALLOWED_GROUPS = ['file', 'image', 'video'];

/** 允许的 MIME（同时用于前端提示与服务端强校验） */
export const ALLOWED_MIME = {
  image: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'image/heic', 'image/heif'],
  video: ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/x-matroska', 'video/webm', 'video/3gpp', 'video/x-m4v'],
  file: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
  ],
};
