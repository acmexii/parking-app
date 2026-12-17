// 별도 프로세스에서 같은 시각에 같은 자리를 예약해 본다.
import { openDb } from '../../server/db.js';
import { createReservation } from '../../server/reservations.js';
import { booking, NOW } from '../booking.js';

const [path, startAt] = process.argv.slice(2);
const db = openDb(path);
while (Date.now() < Number(startAt)) { /* 다른 프로세스와 출발을 맞춘다 */ }
try {
  createReservation(db, () => NOW, 'E001', booking());
  console.log('201');
} catch (e) {
  if (!e.status) throw e;
  console.log(String(e.status));
}
