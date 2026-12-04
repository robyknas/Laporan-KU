import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DAERAH_UNIT, DEFAULT_MONTH, DEFAULT_YEAR, DESA_LIST, KELOMPOK_LIST } from '../src/shared/hierarchy.ts';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'rekapitulasi.db');

let dbInstance: DatabaseSync | null = null;

const INITIAL_DEC_2026_NOMINALS: Record<string, number> = {
  pacing2: 1764000,
  pacing3: 5628000,
  geger: 3185000,
  bomo1: 2487000,
  bomo2: 1103000,
  kunci1: 3050000,
  kunci2: 5743000,
  tlagung_tengah: 1330000,
  tlagung_barat: 2815000,
  tlagung_kalipan: 515000,
  tlagung_5: 2450000,
  jaticilik: 1362000,
  sraturejo: 21375000,
  sumberrejo: 5020000,
  sumberagung: 1127000,
  dampet1: 5541000,
  dampet2: 2130000,
  dampet3: 2145000,
  ngujung: 1623500,
  balongrejo: 2537000,
  kalicilik: 1199000,
};

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      username TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK(role IN ('kelompok', 'desa', 'daerah')),
      unit_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      desa_id TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      password_hash TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS entries (
      kelompok_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      month TEXT NOT NULL,
      nominal INTEGER NOT NULL CHECK(nominal >= 0),
      note TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (kelompok_id, year, month)
    );

    CREATE INDEX IF NOT EXISTS idx_entries_period ON entries (year, month);
  `);

  const now = new Date().toISOString();
  const insertAccount = db.prepare(`
    INSERT OR IGNORE INTO accounts (username, role, unit_id, display_name, desa_id, sort_order, password_hash, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
  `);

  insertAccount.run(DAERAH_UNIT.id, 'daerah', DAERAH_UNIT.id, DAERAH_UNIT.name, null, 0, now);

  for (const desa of DESA_LIST) {
    insertAccount.run(`desa_${desa.id}`, 'desa', desa.id, desa.name, desa.id, desa.sortOrder, now);
  }

  for (const kelompok of KELOMPOK_LIST) {
    insertAccount.run(
      kelompok.id,
      'kelompok',
      kelompok.id,
      kelompok.name,
      kelompok.desaId,
      kelompok.sortOrder,
      now
    );
  }

  const seededRow = db.prepare('SELECT value FROM app_config WHERE key = ?').get('seeded_v1') as
    | { value: string }
    | undefined;

  if (!seededRow) {
    const insertEntry = db.prepare(`
      INSERT OR IGNORE INTO entries (kelompok_id, year, month, nominal, note, updated_by, updated_at)
      VALUES (?, ?, ?, ?, '', 'system_seed', ?)
    `);

    for (const [kelompokId, nominal] of Object.entries(INITIAL_DEC_2026_NOMINALS)) {
      insertEntry.run(kelompokId, DEFAULT_YEAR, DEFAULT_MONTH, nominal, now);
    }

    db.prepare('INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)').run('seeded_v1', '1');
  }

  dbInstance = db;
  return db;
}
