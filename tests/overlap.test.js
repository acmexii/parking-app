import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openDb } from '../server/db.js';
import { addEmployee, booking, login, PASSWORD, setup } from './helpers.js';

const count = (db, table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

describe('겹치는 예약 차단', () => {
  it('일부만 겹쳐도 409이고, 실패한 예약은 흔적을 남기지 않는다', async () => {
    const { app, db } = setup();
    const a = await login(app, 'E001');
    const b = await login(app, 'E002');
    await a.post('/api/reservations').send(booking({ start: 9, end: 12 })).expect(201);

    // 8시는 비어 있고 9시부터 겹친다. 8시 칸도 남으면 안 된다.
    await b.post('/api/reservations').send(booking({ start: 8, end: 10 })).expect(409);
    await b.post('/api/reservations').send(booking({ start: 10, end: 11 })).expect(409);
    await b.post('/api/reservations').send(booking({ start: 0, end: 24 })).expect(409);

    expect(count(db, 'reservations')).toBe(1);
    expect(count(db, 'reservation_hours')).toBe(3);
    expect(count(db, 'audit_log')).toBe(1);
  });

  it('맞닿은 시간, 다른 자리, 다른 날짜는 예약된다', async () => {
    const { app } = setup();
    const a = await login(app);
    await a.post('/api/reservations').send(booking({ start: 9, end: 12 })).expect(201);
    await a.post('/api/reservations').send(booking({ start: 12, end: 13 })).expect(201);
    await a.post('/api/reservations').send(booking({ start: 8, end: 9 })).expect(201);
    await a.post('/api/reservations').send(booking({ space: 'A-08', start: 9, end: 12 })).expect(201);
    await a.post('/api/reservations').send(booking({ date: '2026-12-18', start: 9, end: 12 })).expect(201);
  });

  it('20명이 동시에 눌러도 하나만 성공한다', async () => {
    const { app, db } = setup();
    const ids = Array.from({ length: 20 }, (_, i) => `T${i}`);
    for (const id of ids) addEmployee(db, id);
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}/api`;
      const headers = { 'content-type': 'application/json' };
      const cookies = [];
      for (const empNo of ids) {
        const res = await fetch(`${base}/login`, { method: 'POST', headers, body: JSON.stringify({ empNo, password: PASSWORD }) });
        cookies.push(res.headers.get('set-cookie').split(';')[0]);
      }
      const results = await Promise.all(cookies.map((cookie) =>
        fetch(`${base}/reservations`, { method: 'POST', headers: { ...headers, cookie }, body: JSON.stringify(booking()) })));
      expect(results.map((r) => r.status).sort()).toEqual([201, ...Array(19).fill(409)]);
      expect(count(db, 'reservations')).toBe(1);
      expect(count(db, 'audit_log')).toBe(1);
    } finally {
      server.close();
    }
  }, 30_000);

  it('서버 프로세스가 둘이어도 같은 DB에는 하나만 들어간다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'parking-'));
    const path = join(dir, 'race.db');
    const db = openDb(path);
    try {
      addEmployee(db, 'E001');
      const child = fileURLToPath(new URL('./fixtures/race-child.js', import.meta.url));
      const startAt = Date.now() + 1500;
      const run = () => new Promise((resolve, reject) => {
        const p = spawn(process.execPath, [child, path, String(startAt)]);
        let out = '';
        let err = '';
        p.stdout.on('data', (d) => (out += d));
        p.stderr.on('data', (d) => (err += d));
        p.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err))));
      });
      const results = await Promise.all([run(), run(), run(), run()]);
      expect(results.sort()).toEqual(['201', '409', '409', '409']);
      expect(count(db, 'reservations')).toBe(1);
      expect(count(db, 'reservation_hours')).toBe(9);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it('지난 시간과 잘못된 입력은 거절한다', async () => {
    const { app } = setup();
    const a = await login(app);
    const bad = [
      { date: '2026-12-15' },
      { date: '2026-12-16', start: 9, end: 12 }, // 지금은 10:30
      { start: 12, end: 12 },
      { start: 9, end: 25 },
      { start: 9.5, end: 12 },
      { date: '2026-02-30' },
      { space: 'C-01' },
      { plate: ' ' },
    ];
    for (const over of bad) await a.post('/api/reservations').send(booking(over)).expect(400);
    // 지금 진행 중인 시간 칸은 MVP처럼 예약할 수 있다.
    await a.post('/api/reservations').send(booking({ date: '2026-12-16', start: 10, end: 12 })).expect(201);
  });
});
