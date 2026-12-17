import request from 'supertest';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';
import { openDb } from '../server/db.js';
import { NOW } from './booking.js';

export { booking, NOW } from './booking.js';

export const PASSWORD = 'password-123';

export function addEmployee(db, empNo, name = empNo, { mustChange = 0, password = PASSWORD } = {}) {
  db.prepare('INSERT INTO employees (emp_no, name, pw_hash, must_change) VALUES (?,?,?,?)')
    .run(empNo, name, hashPassword(password), mustChange);
}

export function setup(options = {}) {
  const db = openDb(':memory:');
  const time = { now: NOW };
  addEmployee(db, 'E001', '김하나');
  addEmployee(db, 'E002', '이두리');
  const app = createApp({ db, clock: () => time.now, ...options });
  return { db, app, time };
}

export async function login(app, empNo = 'E001', password = PASSWORD) {
  const agent = request.agent(app);
  await agent.post('/api/login').send({ empNo, password }).expect(200);
  return agent;
}
