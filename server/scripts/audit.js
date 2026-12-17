// 사용법: npm run audit [-- 사번]
import { openDb } from '../db.js';
import { seoulNow } from '../time.js';

const empNo = process.argv[2];
const rows = openDb().prepare(
  `SELECT a.*, e.name FROM audit_log a LEFT JOIN employees e USING (emp_no)
   ${empNo ? 'WHERE a.emp_no = ?' : ''} ORDER BY a.id`,
).all(...(empNo ? [empNo] : []));

const pad = (n) => String(n).padStart(2, '0');
for (const r of rows) {
  const at = seoulNow(new Date(r.at));
  console.log(
    `${at.date} ${pad(at.hour)}:${pad(at.minute)}  ${r.emp_no} ${r.name ?? ''}  ${r.action === 'reserve' ? '예약' : '취소'}  `
    + `#${r.reservation_id} ${r.space_id} ${r.date} ${pad(r.start)}:00~${pad(r.end)}:00`,
  );
}
console.log(`총 ${rows.length}건`);
