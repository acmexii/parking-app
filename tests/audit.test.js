import { describe, expect, it } from 'vitest';
import { booking, login, setup } from './helpers.js';

describe('예약·취소 이력', () => {
  it('누가 언제 예약하고 취소했는지 남는다', async () => {
    const { app, db, time } = setup();
    const a = await login(app, 'E001');
    const b = await login(app, 'E002');
    const { body } = await a.post('/api/reservations').send(booking()).expect(201);
    await b.post('/api/reservations').send(booking()).expect(409);
    await b.delete(`/api/reservations/${body.id}`).expect(403);
    const reservedAt = time.now.toISOString();
    time.now = new Date(time.now.getTime() + 60_000);
    await a.delete(`/api/reservations/${body.id}`).expect(204);

    const rows = db.prepare('SELECT at, emp_no, action, reservation_id, space_id, date, start, "end" FROM audit_log ORDER BY id').all();
    const common = { emp_no: 'E001', reservation_id: body.id, space_id: 'A-07', date: '2026-12-17', start: 9, end: 18 };
    expect(rows).toEqual([
      { at: reservedAt, action: 'reserve', ...common },
      { at: time.now.toISOString(), action: 'cancel', ...common },
    ]);
    expect(db.prepare('SELECT cancelled_at FROM reservations').get().cancelled_at).toBe(time.now.toISOString());
  });

  it('이력은 고치거나 지울 수 없다', async () => {
    const { app, db } = setup();
    const a = await login(app);
    await a.post('/api/reservations').send(booking()).expect(201);
    expect(() => db.prepare("UPDATE audit_log SET emp_no = 'E002'").run()).toThrow(/append-only/);
    expect(() => db.prepare('DELETE FROM audit_log').run()).toThrow(/append-only/);
    expect(() => db.prepare(
      `INSERT OR REPLACE INTO audit_log VALUES (1, 'x', 'E002', 'cancel', 1, 'A-07', '2026-12-17', 9, 18)`,
    ).run()).toThrow(/append-only/);
  });

  it('이력을 남기지 못하면 예약도 남지 않는다', async () => {
    const { app, db } = setup();
    const a = await login(app);
    db.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT, 'disk'); END;");
    await a.post('/api/reservations').send(booking()).expect(500);
    expect(db.prepare('SELECT COUNT(*) AS n FROM reservations').get().n).toBe(0);
    expect(db.prepare('SELECT COUNT(*) AS n FROM reservation_hours').get().n).toBe(0);
  });
});
