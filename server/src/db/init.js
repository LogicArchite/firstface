import { initDb, dbInfo, closeDb } from './index.js';

const info = await initDb();
console.log(`[db] 结构就绪 -> ${info.driver} ${info.target}`);
await closeDb();
