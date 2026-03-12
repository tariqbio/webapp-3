const Database = require('better-sqlite3');
const path = require('path');
const fs   = require('fs');

const dataDir = fs.existsSync('/data') ? '/data' : __dirname;
const db = new Database(path.join(dataDir, 'expenses.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    password      TEXT    NOT NULL,
    avatar        TEXT    NOT NULL DEFAULT '🧑',
    verified      INTEGER NOT NULL DEFAULT 0,
    otp           TEXT,
    otp_expires   TEXT,
    created_at    TEXT    DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS groups (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    description   TEXT    DEFAULT '',
    invite_code   TEXT    NOT NULL UNIQUE,
    owner_id      INTEGER NOT NULL REFERENCES users(id),
    created_at    TEXT    DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS memberships (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id),
    group_id      INTEGER NOT NULL REFERENCES groups(id),
    role          TEXT    NOT NULL DEFAULT 'member',
    joined_at     TEXT    DEFAULT (datetime('now')),
    UNIQUE(user_id, group_id)
  );

  -- entries with optional group_id (NULL = personal/solo)
  CREATE TABLE IF NOT EXISTS entries (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id),
    group_id      INTEGER REFERENCES groups(id),
    date          TEXT    NOT NULL,
    description   TEXT    NOT NULL,
    category      TEXT    NOT NULL,
    type          TEXT    NOT NULL CHECK(type IN ('income','expense')),
    amount        REAL    NOT NULL CHECK(amount > 0),
    created_at    TEXT    DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_entries_user  ON entries(user_id);
  CREATE INDEX IF NOT EXISTS idx_entries_group ON entries(group_id);
  CREATE INDEX IF NOT EXISTS idx_entries_date  ON entries(date);
`);

module.exports = db;
