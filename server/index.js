import OpenAI from 'openai';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { DEFAULT_MODEL } from './recommend.js';

const apiKey = process.env.OPENAI_API_KEY?.trim();
const ai = apiKey ? new OpenAI({ apiKey, timeout: 30_000, maxRetries: 1 }) : null;
const port = Number(process.env.PORT) || 3000;

const sessionSecret = process.env.SESSION_SECRET?.trim() || undefined;
if (!sessionSecret) console.warn('SESSION_SECRET 이 없어 임시 값을 씁니다. 서버를 다시 시작하면 모두 로그아웃됩니다.');

createApp({
  db: openDb(),
  ai,
  sessionSecret,
  model: process.env.OPENAI_MODEL || DEFAULT_MODEL,
  cookieSecure: process.env.COOKIE_SECURE === 'true',
}).listen(port, (error) => {
  if (error) throw error;
  console.log(`주차 예약: http://localhost:${port} (말로 예약 ${ai ? '켜짐' : '꺼짐'})`);
});
