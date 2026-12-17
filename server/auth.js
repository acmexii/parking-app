import { createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';

const scryptAsync = promisify(scrypt);
const COOKIE = 'pk_session';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;
export const MIN_PASSWORD = 8;

export function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const expected = Buffer.from(hash, 'hex');
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

// 없는 사번도 같은 시간이 걸리게 비교 대상으로 쓰는 해시
const DUMMY_HASH = hashPassword(randomBytes(16).toString('hex'));

const readCookie = (req) =>
  (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
const publicUser = (e) => ({ empNo: e.emp_no, name: e.name, mustChange: !!e.must_change });

export function createAuth({ db, clock, cookieSecure, sessionSecret }) {
  // DB 에는 토큰 원문 대신 SESSION_SECRET 으로 서명한 값만 둔다. 비밀값을 바꾸면 모든 로그인이 풀린다.
  const sign = (token) => createHmac('sha256', sessionSecret).update(token).digest('hex');
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: cookieSecure, path: '/' };

  function startSession(res, empNo) {
    const token = randomBytes(32).toString('hex');
    const now = clock().getTime();
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(sign(token), empNo, now + SESSION_MS);
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS });
  }

  function requireAuth(req, res, next) {
    const token = readCookie(req);
    const user = token && db.prepare(
      'SELECT e.* FROM sessions s JOIN employees e USING (emp_no) WHERE s.token_hash = ? AND s.expires_at > ?',
    ).get(sign(token), clock().getTime());
    if (!user) return res.status(401).json({ error: '로그인이 필요해요.' });
    req.user = user;
    next();
  }

  /** 초기 비밀번호를 바꾸기 전에는 예약 기능을 쓸 수 없다. */
  function requireReady(req, res, next) {
    if (req.user.must_change) return res.status(403).json({ error: '비밀번호를 먼저 바꿔 주세요.' });
    next();
  }

  const router = Router();

  router.post('/login', async (req, res) => {
    const empNo = String(req.body?.empNo ?? '').trim();
    const password = String(req.body?.password ?? '');
    const user = db.prepare('SELECT * FROM employees WHERE emp_no = ?').get(empNo);
    const locked = () => res.status(429).json({ error: '로그인에 여러 번 실패했어요. 5분 뒤에 다시 시도해 주세요.' });
    if (user && user.locked_until > clock().getTime()) return locked();
    // 동시에 여러 번 시도해도 횟수를 넘지 못하게, 비교하기 전에 시도 횟수부터 올린다.
    if (user) {
      const { failed } = db.prepare('UPDATE employees SET failed = failed + 1 WHERE emp_no = ? RETURNING failed').get(empNo);
      if (failed > MAX_FAILS) return locked();
    }
    const ok = await verifyPassword(password, user?.pw_hash ?? DUMMY_HASH);
    if (!user || !ok) {
      if (user) {
        db.prepare('UPDATE employees SET failed = 0, locked_until = ? WHERE emp_no = ? AND failed >= ?')
          .run(clock().getTime() + LOCK_MS, empNo, MAX_FAILS);
      }
      return res.status(401).json({ error: '사번 또는 비밀번호가 맞지 않아요.' });
    }
    db.prepare('UPDATE employees SET failed = 0, locked_until = 0 WHERE emp_no = ?').run(empNo);
    startSession(res, empNo);
    res.json(publicUser(user));
  });

  router.post('/logout', (req, res) => {
    const token = readCookie(req);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sign(token));
    res.clearCookie(COOKIE, cookieOptions).status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => res.json(publicUser(req.user)));

  router.post('/password', requireAuth, async (req, res) => {
    const current = String(req.body?.current ?? '');
    const next = String(req.body?.next ?? '');
    if (!(await verifyPassword(current, req.user.pw_hash))) {
      return res.status(400).json({ error: '현재 비밀번호가 맞지 않아요.' });
    }
    if (next.length < MIN_PASSWORD || next === current) {
      return res.status(400).json({ error: `새 비밀번호는 ${MIN_PASSWORD}자 이상이고 지금 비밀번호와 달라야 해요.` });
    }
    db.prepare('UPDATE employees SET pw_hash = ?, must_change = 0 WHERE emp_no = ?').run(hashPassword(next), req.user.emp_no);
    // 다른 기기의 로그인은 끊고 지금 기기만 새로 연결한다.
    db.prepare('DELETE FROM sessions WHERE emp_no = ?').run(req.user.emp_no);
    startSession(res, req.user.emp_no);
    res.json(publicUser({ ...req.user, must_change: 0 }));
  });

  return { router, requireAuth, requireReady };
}
