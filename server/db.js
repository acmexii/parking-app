import Database from 'better-sqlite3';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCHEMA = fileURLToPath(new URL('./schema.sql', import.meta.url));
const SPACES_CSV = fileURLToPath(new URL('../data/주차면.csv', import.meta.url));
export const DEFAULT_DB = fileURLToPath(new URL('../data/parking.db', import.meta.url));

export function openDb(path = process.env.DB_PATH || DEFAULT_DB) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('busy_timeout = 5000');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  // REPLACE 로 감사 기록을 덮어쓰는 것도 삭제 트리거에 걸리게 한다.
  db.pragma('recursive_triggers = ON');
  db.exec(readFileSync(SCHEMA, 'utf8'));
  seedSpaces(db);
  return db;
}

function seedSpaces(db) {
  const insert = db.prepare('INSERT OR IGNORE INTO spaces VALUES (?,?,?,?,?,?,?,?)');
  const lines = readFileSync(SPACES_CSV, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/).slice(1);
  db.transaction(() => {
    for (const line of lines) {
      const [id, floor, zone, no, type, row, col, dist] = line.split(',');
      insert.run(id, floor, zone, +no, type, +row, +col, +dist);
    }
  })();
}
