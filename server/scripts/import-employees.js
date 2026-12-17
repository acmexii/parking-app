// 사용법: npm run employees -- 직원.csv [--reset]
// CSV 열: 사번,이름,초기비밀번호
// 이미 있는 사번은 이름만 갱신한다. --reset 을 붙이면 비밀번호도 초기값으로 되돌린다.
import { readFileSync } from 'node:fs';
import { hashPassword } from '../auth.js';
import { openDb } from '../db.js';

const args = process.argv.slice(2);
const reset = args.includes('--reset');
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('사용법: npm run employees -- 직원.csv [--reset]');
  process.exit(1);
}

// 한글 Excel 이 저장한 CSV 는 CP949 일 수 있다.
function decode(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('euc-kr').decode(buffer);
  }
}

const rows = decode(readFileSync(file)).split(/\r?\n/)
  .map((line) => line.split(',').map((v) => v.trim()))
  .filter((r) => r.some(Boolean));
if (rows[0]?.[0] === '사번') rows.shift();

const bad = rows.find((r) => r.length !== 3 || r.some((v) => !v));
if (bad) {
  console.error(`형식이 맞지 않는 줄이 있어 아무것도 넣지 않았어요 (사번 ${bad[0] || '?'}). 열은 사번,이름,초기비밀번호이고 쉼표를 값에 넣을 수 없어요.`);
  process.exit(1);
}

const db = openDb();
let added = 0;
let updated = 0;
db.transaction(() => {
  for (const [empNo, name, password] of rows) {
    if (!db.prepare('SELECT 1 FROM employees WHERE emp_no = ?').get(empNo)) {
      db.prepare('INSERT INTO employees (emp_no, name, pw_hash) VALUES (?,?,?)').run(empNo, name, hashPassword(password));
      added++;
      continue;
    }
    db.prepare('UPDATE employees SET name = ? WHERE emp_no = ?').run(name, empNo);
    if (reset) {
      db.prepare('UPDATE employees SET pw_hash = ?, must_change = 1, failed = 0, locked_until = 0 WHERE emp_no = ?').run(hashPassword(password), empNo);
      db.prepare('DELETE FROM sessions WHERE emp_no = ?').run(empNo);
    }
    updated++;
  }
})();
console.log(`추가 ${added}명, 갱신 ${updated}명${reset ? ' (비밀번호 초기화)' : ''}`);
