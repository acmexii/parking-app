import express from 'express';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAuth } from './auth.js';
import { DEFAULT_MODEL, rateLimiter, readRequest } from './recommend.js';
import { cancelReservation, createReservation, HttpError, occupancy, upcomingReservations } from './reservations.js';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));

/** @param ai OpenAI 클라이언트. 없으면 말로 예약하는 기능을 끈다. */
export function createApp({ db, clock = () => new Date(), ai = null, model = DEFAULT_MODEL, cookieSecure = false, sessionSecret = randomBytes(32).toString('hex') }) {
  const app = express();
  const auth = createAuth({ db, clock, cookieSecure, sessionSecret });
  const allow = rateLimiter(clock);
  const member = [auth.requireAuth, auth.requireReady];

  app.disable('x-powered-by');

  const api = express.Router();
  // 다른 사이트의 폼 전송이 쿠키를 타고 들어오지 못하게 JSON 만 받는다.
  api.use((req, res, next) => {
    if (req.method === 'POST' && !(req.headers['content-type'] || '').startsWith('application/json')) {
      return res.status(415).json({ error: '지원하지 않는 요청이에요.' });
    }
    next();
  });
  api.use(express.json({ limit: '10kb' }));
  api.use(auth.router);

  api.get('/config', (req, res) => res.json({ ai: !!ai }));

  api.get('/spaces', member, (req, res) => {
    res.json(db.prepare('SELECT id, floor, zone, no, type, dist FROM spaces ORDER BY zone, no').all());
  });
  api.get('/occupancy', member, (req, res) => res.json(occupancy(db, req.query.date)));
  api.get('/reservations/mine', member, (req, res) => res.json(upcomingReservations(db, clock, req.user.emp_no)));
  api.post('/reservations', member, (req, res) => {
    res.status(201).json(createReservation(db, clock, req.user.emp_no, req.body));
  });
  api.delete('/reservations/:id', member, (req, res) => {
    cancelReservation(db, clock, req.user.emp_no, Number(req.params.id));
    res.status(204).end();
  });

  api.post('/recommend', member, async (req, res) => {
    if (!ai) throw new HttpError(404, '말로 예약하는 기능이 꺼져 있어요.');
    const text = String(req.body?.text ?? '').trim().slice(0, 300);
    if (!text) throw new HttpError(400, '원하는 조건을 적어 주세요.');
    if (!allow(req.user.emp_no)) throw new HttpError(429, '요청이 많아요. 잠시 후 다시 시도해 주세요.');
    res.json(await readRequest(ai, model, text, clock()));
  });

  api.use((req, res) => res.status(404).json({ error: '없는 주소예요.' }));
  app.use('/api', api);

  if (existsSync(DIST)) app.use(express.static(DIST));

  app.use((err, req, res, next) => {
    const status = err.status ?? 500;
    if (status >= 500 && !(err instanceof HttpError)) console.error(err);
    const message = err instanceof HttpError ? err.message : '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
    res.status(status).json({ error: message });
  });

  return app;
}
