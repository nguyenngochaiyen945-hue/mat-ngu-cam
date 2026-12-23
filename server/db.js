// Cơ sở dữ liệu SQLite (node:sqlite tích hợp sẵn trong Node.js 22+)
'use strict';
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });

const db = new DatabaseSync(process.env.DB_FILE || path.join(DATA_DIR, 'matngu.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS teachers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  school TEXT DEFAULT '',
  pass_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_tokens (
  token TEXT PRIMARY KEY,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS question_sets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject TEXT DEFAULT '',
  grade TEXT DEFAULT '',
  topic TEXT DEFAULT '',
  lesson TEXT DEFAULT '',
  description TEXT DEFAULT '',
  practice_code TEXT UNIQUE,
  practice_enabled INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  set_id INTEGER NOT NULL REFERENCES question_sets(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  type TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  points INTEGER NOT NULL DEFAULT 100,
  time_limit INTEGER NOT NULL DEFAULT 30,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_q_set ON questions(set_id, position);
CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  original_name TEXT,
  mime TEXT,
  size INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS game_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  set_id INTEGER,
  set_title TEXT,
  code TEXT NOT NULL,
  mode TEXT NOT NULL,
  settings TEXT NOT NULL,
  questions_snapshot TEXT NOT NULL,
  status TEXT NOT NULL,
  boss_defeated INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_gs_teacher ON game_sessions(teacher_id, created_at);
CREATE TABLE IF NOT EXISTS session_players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  player_key TEXT NOT NULL,
  name TEXT NOT NULL,
  student_code TEXT DEFAULT '',
  hero TEXT NOT NULL,
  team INTEGER DEFAULT -1,
  knowledge REAL DEFAULT 0,
  xp INTEGER DEFAULT 0,
  gold INTEGER DEFAULT 0,
  level INTEGER DEFAULT 1,
  power INTEGER DEFAULT 0,
  correct INTEGER DEFAULT 0,
  wrong INTEGER DEFAULT 0,
  answered INTEGER DEFAULT 0,
  total_time_ms INTEGER DEFAULT 0,
  race_points REAL DEFAULT 0,
  coins INTEGER DEFAULT 0,
  falls INTEGER DEFAULT 0,
  arrivals INTEGER DEFAULT 0,
  finishes INTEGER DEFAULT 0,
  crowns INTEGER DEFAULT 0,
  best_streak INTEGER DEFAULT 0,
  race_detail TEXT DEFAULT '',
  joined_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sp_session ON session_players(session_id);
CREATE TABLE IF NOT EXISTS answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES session_players(id) ON DELETE CASCADE,
  q_index INTEGER NOT NULL,
  question_id INTEGER,
  round TEXT NOT NULL DEFAULT 'main',
  answer TEXT,
  ratio REAL NOT NULL DEFAULT 0,
  is_correct INTEGER NOT NULL DEFAULT 0,
  points REAL NOT NULL DEFAULT 0,
  speed_bonus REAL NOT NULL DEFAULT 0,
  time_ms INTEGER NOT NULL DEFAULT 0,
  needs_grading INTEGER NOT NULL DEFAULT 0,
  graded INTEGER NOT NULL DEFAULT 0,
  teacher_comment TEXT DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE(session_id, player_id, q_index, round)
);
CREATE INDEX IF NOT EXISTS idx_ans_session ON answers(session_id);
CREATE TABLE IF NOT EXISTS practice_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  set_id INTEGER NOT NULL REFERENCES question_sets(id) ON DELETE CASCADE,
  name TEXT,
  student_code TEXT,
  correct INTEGER, total INTEGER, knowledge REAL,
  created_at INTEGER NOT NULL
);
`);

// bổ sung cột cho dữ liệu điều tra (an toàn khi chạy nhiều lần)
{
  const cols = new Set(db.prepare('PRAGMA table_info(session_players)').all().map(c => c.name));
  for (const [c, def] of [['investigation', 'REAL DEFAULT 0'], ['evidence', 'INTEGER DEFAULT 0'], ['testimonies', 'INTEGER DEFAULT 0'], ['fragments', 'INTEGER DEFAULT 0'], ['events_helped', 'INTEGER DEFAULT 0'], ['vote', "TEXT DEFAULT ''"], ['vote_correct', 'INTEGER DEFAULT 0'], ['solved', 'INTEGER DEFAULT 0'], ['team_role', "TEXT DEFAULT ''"]])
    if (!cols.has(c)) db.exec(`ALTER TABLE session_players ADD COLUMN ${c} ${def}`);
  for (const [c, def] of [['artist', "TEXT DEFAULT ''"], ['rhythm', 'REAL DEFAULT 0'], ['notes_got', 'INTEGER DEFAULT 0'], ['energy', 'REAL DEFAULT 0'], ['perfect', 'INTEGER DEFAULT 0'], ['rhythm_runs', 'INTEGER DEFAULT 0'], ['loops', 'INTEGER DEFAULT 0'], ['upgrades', 'INTEGER DEFAULT 0'], ['rhythm_acc', 'REAL DEFAULT 0']])
    if (!cols.has(c)) db.exec(`ALTER TABLE session_players ADD COLUMN ${c} ${def}`);
  for (const [c, def] of [['popped', 'INTEGER DEFAULT 0'], ['shots_fired', 'INTEGER DEFAULT 0'], ['shots_got', 'INTEGER DEFAULT 0'], ['giant_taps', 'INTEGER DEFAULT 0']])
    if (!cols.has(c)) db.exec(`ALTER TABLE session_players ADD COLUMN ${c} ${def}`);
  const gcols = new Set(db.prepare('PRAGMA table_info(game_sessions)').all().map(c => c.name));
  if (!gcols.has('case_info')) db.exec("ALTER TABLE game_sessions ADD COLUMN case_info TEXT DEFAULT ''");
}
function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { db, tx, DATA_DIR };
