import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { addEmployee, booking, login, NOW, PASSWORD, setup } from './helpers.js';

const attempt = (app, password, empNo = 'E001') => request(app).post('/api/login').send({ empNo, password });

describe('사번 로그인', () => {
  it('로그인하지 않으면 401', async () => {
    const { app } = setup();
    await request(app).get('/api/me').expect(401);
    await request(app).get('/api/spaces').expect(401);
    await request(app).get('/api/occupancy?date=2026-12-17').expect(401);
    await request(app).post('/api/reservations').send(booking()).expect(401);
    await request(app).delete('/api/reservations/1').expect(401);
    await request(app).post('/api/recommend').send({ text: '내일' }).expect(401);
  });

  it('틀린 비밀번호와 없는 사번은 같은 답을 준다', async () => {
    const { app } = setup();
    const wrong = await attempt(app, 'nope').expect(401);
    const unknown = await attempt(app, 'nope', 'E999').expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('5번 틀리면 5분 동안 맞는 비밀번호도 막힌다', async () => {
    const { app, time } = setup();
    for (let i = 0; i < 5; i++) await attempt(app, 'nope').expect(401);
    await attempt(app, PASSWORD).expect(429);
    time.now = new Date(time.now.getTime() + 5 * 60_000 + 1);
    await attempt(app, PASSWORD).expect(200);
  });

  it('동시에 여러 번 시도해도 5번까지만 비교한다', async () => {
    const { app } = setup();
    const results = await Promise.all(Array.from({ length: 12 }, () => attempt(app, 'nope')));
    expect(results.filter((r) => r.status === 401)).toHaveLength(5);
    expect(results.filter((r) => r.status === 429)).toHaveLength(7);
  });

  it('쿠키는 HttpOnly·SameSite 이고, 로그아웃하면 더는 쓸 수 없다', async () => {
    const { app } = setup();
    const res = await attempt(app, PASSWORD).expect(200);
    const [cookie] = res.headers['set-cookie'];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    await request(app).post('/api/logout').set('Cookie', cookie).send({}).expect(204);
    await request(app).get('/api/me').set('Cookie', cookie).expect(401);
  });

  it('SESSION_SECRET 이 같으면 재시작 뒤에도 로그인이 유지되고, 바꾸면 풀린다', async () => {
    const { app, db } = setup({ sessionSecret: 'first-secret' });
    const [cookie] = (await attempt(app, PASSWORD).expect(200)).headers['set-cookie'];
    const restart = (sessionSecret) => createApp({ db, clock: () => NOW, sessionSecret });
    await request(restart('first-secret')).get('/api/me').set('Cookie', cookie).expect(200);
    await request(restart('other-secret')).get('/api/me').set('Cookie', cookie).expect(401);
  });

  it('JSON 이 아닌 POST 는 받지 않는다', async () => {
    const { app } = setup();
    await request(app).post('/api/login').type('form').send('empNo=E001&password=x').expect(415);
  });

  it('첫 로그인은 비밀번호를 바꿔야 예약할 수 있다', async () => {
    const { app, db } = setup();
    addEmployee(db, 'N001', '신입', { mustChange: 1 });
    const agent = await login(app, 'N001');
    const other = await login(app, 'N001');
    await agent.post('/api/reservations').send(booking()).expect(403);
    await agent.post('/api/password').send({ current: PASSWORD, next: 'short' }).expect(400);
    await agent.post('/api/password').send({ current: 'wrong', next: 'new-password-1' }).expect(400);
    await agent.post('/api/password').send({ current: PASSWORD, next: PASSWORD }).expect(400);
    await agent.post('/api/password').send({ current: PASSWORD, next: 'new-password-1' }).expect(200);
    await agent.post('/api/reservations').send(booking()).expect(201);
    await other.get('/api/me').expect(401); // 다른 기기의 로그인은 끊긴다
    await attempt(app, PASSWORD, 'N001').expect(401);
    await attempt(app, 'new-password-1', 'N001').expect(200);
  });
});

describe('본인 예약만', () => {
  it('남의 예약은 취소할 수 없고, 본문의 사번은 무시한다', async () => {
    const { app, db } = setup();
    const a = await login(app, 'E001');
    const b = await login(app, 'E002');
    const { body } = await b.post('/api/reservations').send(booking({ empNo: 'E001', emp_no: 'E001' })).expect(201);
    expect(db.prepare('SELECT emp_no FROM reservations').get().emp_no).toBe('E002');

    await a.delete(`/api/reservations/${body.id}`).expect(403);
    expect((await a.get('/api/reservations/mine')).body).toEqual([]);
    expect((await b.get('/api/reservations/mine')).body).toHaveLength(1);

    await b.delete(`/api/reservations/${body.id}`).expect(204);
    await b.delete(`/api/reservations/${body.id}`).expect(404);
    await a.post('/api/reservations').send(booking()).expect(201); // 취소된 시간은 다시 열린다
  });

  it('점유 현황에는 누가 예약했는지 나오지 않는다', async () => {
    const { app } = setup();
    const a = await login(app, 'E001');
    const b = await login(app, 'E002');
    await a.post('/api/reservations').send(booking({ start: 9, end: 11 })).expect(201);
    const res = await b.get('/api/occupancy?date=2026-12-17').expect(200);
    expect(res.body).toEqual({ 'A-07': [9, 10] });
  });

  it('이미 끝난 예약은 취소할 수 없다', async () => {
    const { app, time } = setup();
    const a = await login(app);
    const { body } = await a.post('/api/reservations').send(booking({ start: 9, end: 10 })).expect(201);
    time.now = new Date('2026-12-17T10:00:00+09:00');
    await a.delete(`/api/reservations/${body.id}`).expect(409);
  });
});
