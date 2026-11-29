import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { initDb, get, dbInfo } from './db/index.js';
import { HttpError } from './util/errors.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { teacherRouter } from './routes/teacher.js';
import { studentRouter } from './routes/student.js';
import { uploadRouter } from './routes/uploads.js';
import { fileRouter } from './routes/files.js';
import { h5Router } from './routes/h5.js';
import { messageRouter } from './routes/messages.js';
import { notificationRouter } from './routes/notifications.js';
import { seedDatabase } from './seed.js';

/* 文件日志：作为后台任务/服务运行时看不到控制台，出错时靠 logs\server.log 排查 */
const logDir = path.join(config.rootDir, 'logs');
try {
  fs.mkdirSync(logDir, { recursive: true });
} catch {
  /* 忽略：目录已存在或无权限 */
}
const logPath = path.join(logDir, 'server.log');
function logLine(text) {
  try {
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${text}\n`);
  } catch {
    /* 忽略写日志失败，不能影响主流程 */
  }
}

process.on('uncaughtException', (err) => {
  logLine(`uncaughtException ${err?.stack || err}`);
  console.error(err);
  process.exit(1);
});
process.on('unhandledRejection', (err) => {
  logLine(`unhandledRejection ${err?.stack || err}`);
});

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});
app.use(cookieParser());
app.use(express.json({ limit: config.limits.jsonBodyLimit }));
app.use(express.urlencoded({ extended: false, limit: config.limits.jsonBodyLimit }));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString(), db: dbInfo() }));

app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/teacher', teacherRouter);
app.use('/api/student', studentRouter);
app.use('/api/uploads', uploadRouter);
app.use('/api/files', fileRouter);
app.use('/api/h5', h5Router);
app.use('/api/messages', messageRouter);
app.use('/api/notifications', notificationRouter);

app.use('/api', (req, res) => res.status(404).json({ message: '接口不存在' }));

/* 生产环境托管前端构建产物 */
if (fs.existsSync(config.paths.webDist)) {
  app.use(express.static(config.paths.webDist, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(config.paths.webDist, 'index.html'));
  });
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message, code: err.code });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ message: '请求体过大（上传请使用分片接口）' });
  }
  console.error('[error]', req.method, req.originalUrl, err);
  logLine(`ERROR ${req.method} ${req.originalUrl} :: ${err?.stack || err}`);
  res.status(500).json({ message: '服务器出错了，请稍后重试' });
});

const info = await initDb();
const existing = await get('SELECT COUNT(*) AS n FROM users');
if (Number(existing?.n || 0) === 0) {
  console.log('[seed] 检测到空库，正在写入演示数据…');
  await seedDatabase();
}

app.listen(config.port, config.host, () => {
  logLine(`STARTED ${config.host}:${config.port} db=${info.driver} target=${info.target} publicUrl=${config.publicUrl}`);
  console.log('');
  console.log('  作业提交系统已启动');
  console.log(`  监听地址    ${config.host}:${config.port}`);
  console.log(`  数据库      ${info.driver} → ${info.target}`);
  if (info.fallbackReason) console.log(`  注意        ${info.fallbackReason}`);
  console.log(`  本机访问    http://localhost:${config.port}`);
  console.log(`  局域网访问  ${config.publicUrl}`);
  console.log('');
});
