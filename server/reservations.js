import { isRealDate, seoulNow } from './time.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const COLUMNS = 'id, space_id AS space, date, start, "end", name, plate';
const TAKEN = '방금 다른 분이 이 시간에 예약했어요. 다른 자리를 골라 주세요.';

function audit(db, at, empNo, action, r) {
  db.prepare('INSERT INTO audit_log (at, emp_no, action, reservation_id, space_id, date, start, "end") VALUES (?,?,?,?,?,?,?,?)')
    .run(at, empNo, action, r.id, r.space, r.date, r.start, r.end);
}

export function createReservation(db, clock, empNo, input) {
  const { space, date, start, end } = input ?? {};
  const name = String(input?.name ?? '').trim();
  const plate = String(input?.plate ?? '').trim();

  if (!name || !plate || name.length > 30 || plate.length > 20) throw new HttpError(400, '이름과 차량번호를 확인해 주세요.');
  if (!isRealDate(date) || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end <= start) {
    throw new HttpError(400, '날짜와 시간을 다시 골라 주세요.');
  }
  if (!db.prepare('SELECT 1 FROM spaces WHERE id = ?').get(space)) throw new HttpError(400, '없는 자리예요.');

  const at = clock();
  const now = seoulNow(at);
  if (date < now.date || (date === now.date && start < now.hour)) {
    throw new HttpError(400, '이미 지난 시간이에요. 시간을 다시 골라 주세요.');
  }

  // 예약, 시간 칸, 이력은 전부 남거나 전부 남지 않는다.
  const run = db.transaction(() => {
    const { lastInsertRowid } = db.prepare(
      'INSERT INTO reservations (space_id, date, start, "end", name, plate, emp_no, created_at) VALUES (?,?,?,?,?,?,?,?)',
    ).run(space, date, start, end, name, plate, empNo, at.toISOString());
    const id = Number(lastInsertRowid);
    const hold = db.prepare('INSERT INTO reservation_hours VALUES (?,?,?,?)');
    for (let h = start; h < end; h++) hold.run(space, date, h, id);
    const reservation = { id, space, date, start, end, name, plate };
    audit(db, at.toISOString(), empNo, 'reserve', reservation);
    return reservation;
  });

  try {
    return run.immediate();
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') throw new HttpError(409, TAKEN);
    throw e;
  }
}

export function cancelReservation(db, clock, empNo, id) {
  const at = clock();
  const now = seoulNow(at);
  db.transaction(() => {
    const r = db.prepare(`SELECT ${COLUMNS}, emp_no, cancelled_at FROM reservations WHERE id = ?`).get(id);
    if (!r || r.cancelled_at) throw new HttpError(404, '이미 취소되었거나 없는 예약이에요.');
    if (r.emp_no !== empNo) throw new HttpError(403, '본인 예약만 취소할 수 있어요.');
    if (r.date < now.date || (r.date === now.date && r.end <= now.hour)) throw new HttpError(409, '이미 끝난 예약은 취소할 수 없어요.');
    db.prepare('UPDATE reservations SET cancelled_at = ? WHERE id = ?').run(at.toISOString(), r.id);
    db.prepare('DELETE FROM reservation_hours WHERE reservation_id = ?').run(r.id);
    audit(db, at.toISOString(), empNo, 'cancel', r);
  }).immediate();
}

export function upcomingReservations(db, clock, empNo) {
  const now = seoulNow(clock());
  return db.prepare(
    `SELECT ${COLUMNS} FROM reservations
     WHERE emp_no = ? AND cancelled_at IS NULL AND (date > ? OR (date = ? AND "end" > ?))
     ORDER BY date, start`,
  ).all(empNo, now.date, now.date, now.hour);
}

/** 점유 여부만 돌려준다. 누가 예약했는지는 내보내지 않는다. */
export function occupancy(db, date) {
  if (!isRealDate(date)) throw new HttpError(400, '날짜를 확인해 주세요.');
  const taken = {};
  for (const { space_id, hour } of db.prepare('SELECT space_id, hour FROM reservation_hours WHERE date = ?').all(date)) {
    (taken[space_id] ??= []).push(hour);
  }
  return taken;
}
