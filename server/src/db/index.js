import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { fmt } from '../util/time.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {'mssql'|'sqlite'} */
let driver = config.db.client === 'mssql' ? 'mssql' : 'sqlite';
let pool = null;
let sqliteDb = null;
let mssql = null;
let fallbackReason = null;

export const dbInfo = () => ({
  driver,
  target: driver === 'mssql' ? `${config.db.server}:${config.db.port}/${config.db.database}` : config.db.sqliteFile,
  fallbackReason,
});

export const dbDriver = () => driver;

function safeIdent(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name)) throw new Error(`非法的数据库名: ${name}`);
  return name;
}

function splitStatements(text) {
  const out = [];
  let buf = '';
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      buf += ch;
      if (ch === quote && text[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === '-' && text[i + 1] === '-') {
      while (i < text.length && text[i] !== '\n') i += 1;
      buf += '\n';
      continue;
    }
    if (ch === ';') {
      const stmt = buf.trim();
      if (stmt) out.push(stmt);
      buf = '';
      continue;
    }
    buf += ch;
  }
  const last = buf.trim();
  if (last) out.push(last);
  return out;
}

function schemaFile() {
  return driver === 'mssql' ? 'schema.mssql.sql' : 'schema.sqlite.sql';
}

/* ------------------------------ 参数与行规范化 ------------------------------ */

function normParam(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

function normRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === 'boolean') out[k] = v ? 1 : 0;
    else if (v instanceof Date) out[k] = fmt(v);
    else out[k] = v;
  }
  return out;
}

function mssqlText(text) {
  let i = 0;
  return text.replace(/\?/g, () => `@p${i++}`);
}

function bindParams(request, params) {
  const types = mssql;
  params.forEach((raw, index) => {
    const value = normParam(raw);
    const name = `p${index}`;
    if (value === null) request.input(name, types.NVarChar(types.MAX), null);
    else if (typeof value === 'number') {
      if (Number.isInteger(value)) request.input(name, types.BigInt, value);
      else request.input(name, types.Float, value);
    } else if (typeof value === 'boolean') request.input(name, types.Bit, value ? 1 : 0);
    else request.input(name, types.NVarChar(types.MAX), String(value));
  });
}

function withOutput(sqlText) {
  if (!/^\s*insert\s+into/i.test(sqlText)) return sqlText;
  if (/\boutput\b/i.test(sqlText)) return sqlText;
  return sqlText.replace(/\bvalues\b/i, 'OUTPUT INSERTED.id VALUES');
}

/* --------------------------------- 初始化 --------------------------------- */

async function initMssql() {
  const mod = await import('mssql');
  mssql = mod.default;
  const base = {
    server: config.db.server,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    options: {
      encrypt: config.db.encrypt,
      trustServerCertificate: true,
      enableArithAbort: true,
    },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    connectionTimeout: 5000,
    requestTimeout: 30000,
  };
  const dbName = safeIdent(config.db.database);
  const master = await new mssql.ConnectionPool({ ...base, database: 'master' }).connect();
  await master.request().query(`IF DB_ID(N'${dbName}') IS NULL CREATE DATABASE [${dbName}]`);
  await master.close();
  pool = await new mssql.ConnectionPool({ ...base, database: dbName }).connect();
}

async function initSqlite() {
  const { DatabaseSync } = await import('node:sqlite');
  fs.mkdirSync(path.dirname(config.db.sqliteFile), { recursive: true });
  sqliteDb = new DatabaseSync(config.db.sqliteFile);
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA busy_timeout = 5000;');
}

export async function initDb() {
  const wanted = config.db.client;
  if (wanted === 'mssql' || wanted === 'auto') {
    driver = 'mssql';
    let lastErr = null;
    // auto 模式：开机时 SQL Server 可能比网站晚启动，多等几轮再决定是否回退
    const attempts = wanted === 'auto' ? 6 : 1;
    for (let i = 0; i < attempts; i += 1) {
      try {
        await initMssql();
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (i < attempts - 1) {
          console.warn(`[db] 连接 SQL Server 失败（第 ${i + 1}/${attempts} 次），8 秒后重试：${err.message}`);
          await new Promise((r) => setTimeout(r, 8000));
        }
      }
    }

    if (lastErr) {
      if (wanted === 'mssql') {
        throw new Error(`连接 SQL Server 失败：${lastErr.message}\n请确认 SQL Server 服务已启动并开启了 TCP 1433。`);
      }
      fallbackReason = `SQL Server 暂不可用（${String(lastErr.message).slice(0, 120)}），已自动改用本地 SQLite`;
      console.warn(`[db] ${fallbackReason}`);
      driver = 'sqlite';
      if (pool) {
        try {
          await pool.close();
        } catch {
          /* ignore */
        }
        pool = null;
      }
      await initSqlite();
    }
  } else {
    driver = 'sqlite';
    await initSqlite();
  }

  const ddl = fs.readFileSync(path.join(__dirname, schemaFile()), 'utf8');
  for (const stmt of splitStatements(ddl)) {
    if (driver === 'mssql') await pool.request().query(stmt);
    else sqliteDb.exec(stmt);
  }
  return dbInfo();
}

/* ---------------------------------- 查询 ---------------------------------- */

export async function all(sqlText, params = []) {
  if (driver === 'mssql') {
    const request = pool.request();
    bindParams(request, params);
    const res = await request.query(mssqlText(sqlText));
    return (res.recordset || []).map(normRow);
  }
  return sqliteDb.prepare(sqlText).all(...params.map(normParam)).map((row) => ({ ...row }));
}

export async function get(sqlText, params = []) {
  const rows = await all(sqlText, params);
  return rows.length ? rows[0] : null;
}

export async function run(sqlText, params = []) {
  if (driver === 'mssql') {
    const request = pool.request();
    bindParams(request, params);
    const text = withOutput(mssqlText(sqlText));
    const res = await request.query(text);
    const id = res.recordset && res.recordset[0] ? Number(res.recordset[0].id) : 0;
    return { insertId: Number.isFinite(id) ? id : 0, affectedRows: Number(res.rowsAffected?.[0] || 0) };
  }
  const res = sqliteDb.prepare(sqlText).run(...params.map(normParam));
  return { insertId: Number(res.lastInsertRowid || 0), affectedRows: Number(res.changes || 0) };
}

/** 事务：回调内使用 q.all / q.get / q.run */
export async function tx(fn) {
  if (driver === 'mssql') {
    const transaction = new mssql.Transaction(pool);
    await transaction.begin();
    const req = () => {
      const r = new mssql.Request(transaction);
      return r;
    };
    const scope = {
      all: async (sqlText, p = []) => {
        const r = req();
        bindParams(r, p);
        const res = await r.query(mssqlText(sqlText));
        return (res.recordset || []).map(normRow);
      },
      get: async (sqlText, p = []) => {
        const rows = await scope.all(sqlText, p);
        return rows.length ? rows[0] : null;
      },
      run: async (sqlText, p = []) => {
        const r = req();
        bindParams(r, p);
        const res = await r.query(withOutput(mssqlText(sqlText)));
        const id = res.recordset && res.recordset[0] ? Number(res.recordset[0].id) : 0;
        return { insertId: Number.isFinite(id) ? id : 0, affectedRows: Number(res.rowsAffected?.[0] || 0) };
      },
    };
    try {
      const result = await fn(scope);
      await transaction.commit();
      return result;
    } catch (err) {
      try {
        await transaction.rollback();
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  const scope = {
    all: (sqlText, p = []) => sqliteDb.prepare(sqlText).all(...p.map(normParam)).map((row) => ({ ...row })),
    get: (sqlText, p = []) => {
      const rows = sqliteDb.prepare(sqlText).all(...p.map(normParam));
      return rows.length ? { ...rows[0] } : null;
    },
    run: (sqlText, p = []) => {
      const res = sqliteDb.prepare(sqlText).run(...p.map(normParam));
      return { insertId: Number(res.lastInsertRowid || 0), affectedRows: Number(res.changes || 0) };
    },
  };
  sqliteDb.exec('BEGIN IMMEDIATE');
  try {
    const result = await fn(scope);
    sqliteDb.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      sqliteDb.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw err;
  }
}

/** LIKE 查询参数（去除通配符，全部走参数化） */
export function likeTerm(input) {
  return `%${String(input ?? '').replace(/[%_\\[\]]/g, '')}%`;
}

export async function closeDb() {
  if (driver === 'mssql' && pool) await pool.close();
  if (driver === 'sqlite' && sqliteDb) sqliteDb.close();
}
