// Sao lưu dữ liệu sang PostgreSQL (ví dụ Neon miễn phí) cho máy chủ không có ổ đĩa bền vững (gói Free của Render).
// Khi khởi động: tải bản sao lưu về thư mục dữ liệu trước khi mở CSDL SQLite.
// Khi chạy: cứ vài giây, nếu dữ liệu thay đổi thì gửi bản chụp CSDL + tệp tải lên + khóa bí mật lên PostgreSQL.
// Khi tắt (Render gửi SIGTERM lúc ngủ hoặc cập nhật): sao lưu lần cuối rồi mới thoát.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_NAME = 'matngu.db';
const INTERVAL = +(process.env.BACKUP_INTERVAL_MS || 10000);
let pool = null, ready = false, busy = null, lastChanges = -1, prevAt = 0;
const savedFiles = new Map(); // tên tệp → kích thước đã lưu

function log(...a) { console.log('[sao lưu]', ...a); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function makePool() {
  const { Pool } = require('pg');
  return new Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 20000, connectionTimeoutMillis: 8000 });
}

// tải dữ liệu đã sao lưu về máy; trả về true nếu có thể sao lưu tiếp (kết nối được)
async function restore() {
  if (!process.env.DATABASE_URL) return false;
  pool = makePool();
  pool.on('error', (e) => log('lỗi kết nối:', e.message));
  for (let i = 1; i <= 3; i++) {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS mn_files (name TEXT PRIMARY KEY, data BYTEA NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      const { rows } = await pool.query(`SELECT name, data FROM mn_files WHERE name NOT LIKE '%.prev'`);
      fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
      for (const r of rows) {
        const file = path.join(DATA_DIR, r.name);
        if (!file.startsWith(path.resolve(DATA_DIR) + path.sep)) continue;
        if (r.name === DB_NAME) for (const ext of ['-wal', '-shm']) fs.rmSync(file + ext, { force: true });
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, r.data, r.name === '.token-secret' ? { mode: 0o600 } : undefined);
        savedFiles.set(r.name, r.data.length);
      }
      ready = true;
      log(rows.length ? `đã khôi phục ${rows.length} tệp từ PostgreSQL` : 'chưa có bản sao lưu, bắt đầu với dữ liệu mới');
      return true;
    } catch (e) {
      log(`không kết nối được PostgreSQL (lần ${i}):`, e.message);
      await sleep(i * 2000);
    }
  }
  // không tải được bản sao lưu → KHÔNG sao lưu đè, tránh ghi dữ liệu rỗng lên bản cũ
  log('TẮT sao lưu vì không đọc được bản sao lưu cũ. Kiểm tra biến DATABASE_URL.');
  return false;
}

async function put(client, name, data) {
  await client.query(`INSERT INTO mn_files (name, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [name, data]);
}

async function backupNow(db, force = false) {
  if (!ready) return;
  if (busy) return busy;
  busy = (async () => {
    const changes = db.prepare('SELECT total_changes() AS c').get().c;
    const files = listFiles();
    const newFiles = files.filter(f => savedFiles.get(f.name) !== f.size);
    if (!force && changes === lastChanges && !newFiles.length) return;
    const tmp = path.join(os.tmpdir(), `tp-snap-${process.pid}.db`);
    fs.rmSync(tmp, { force: true });
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const snap = fs.readFileSync(tmp); fs.rmSync(tmp, { force: true });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // giữ thêm một bản cũ (tối đa mỗi giờ một lần) phòng khi cần quay lại
      if (Date.now() - prevAt > 3600e3) { await client.query(`INSERT INTO mn_files (name, data, updated_at) SELECT name || '.prev', data, now() FROM mn_files WHERE name = $1 ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [DB_NAME]); prevAt = Date.now(); }
      await put(client, DB_NAME, snap);
      for (const f of newFiles) await put(client, f.name, fs.readFileSync(path.join(DATA_DIR, f.name)));
      await client.query('COMMIT');
      lastChanges = changes; lastOk = Date.now(); for (const f of newFiles) savedFiles.set(f.name, f.size);
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
    finally { client.release(); }
  })().catch(e => log('sao lưu thất bại, sẽ thử lại:', e.message)).finally(() => { busy = null; });
  return busy;
}

function listFiles() {
  const out = [];
  const sec = path.join(DATA_DIR, '.token-secret');
  if (fs.existsSync(sec)) out.push({ name: '.token-secret', size: fs.statSync(sec).size });
  const up = path.join(DATA_DIR, 'uploads');
  for (const n of fs.existsSync(up) ? fs.readdirSync(up) : []) { const st = fs.statSync(path.join(up, n)); if (st.isFile()) out.push({ name: 'uploads/' + n, size: st.size }); }
  return out;
}

function start(db) {
  if (!ready) return;
  setInterval(() => backupNow(db), INTERVAL).unref();
  let stopping = false;
  const stop = async (sig) => {
    if (stopping) return; stopping = true;
    log(`nhận ${sig}, sao lưu lần cuối…`);
    try { await backupNow(db, true); } catch { }
    try { await pool.end(); } catch { }
    process.exit(0);
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
  log(`đang bật: sao lưu mỗi ${INTERVAL / 1000} giây khi có thay đổi`);
}

let lastOk = 0;
function status() { return { enabled: ready, lastBackup: lastOk ? new Date(lastOk).toISOString() : null }; }
module.exports = { restore, start, backupNow, status };
