// GitHub Pages 같은 정적 호스팅용 백엔드. 서버 API 와 같은 경로·응답을 localStorage 로 흉내 낸다.
// 계정과 예약이 이 브라우저에만 저장되므로 시연용이다(보안·공유 기능 없음).
import csv from '../../data/주차면.csv?raw';
import { isRealDate, seoulNow } from '../../server/time.js';

export class Fail extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const DB_KEY = 'pk_local_db';
const SESSION_KEY = 'pk_local_session';
const MIN_PASSWORD = 8;

const SPACES = csv.replace(/^﻿/, '').trim().split(/\r?\n/).slice(1).map((line) => {
  const [id, floor, zone, no, type, , , dist] = line.split(',');
  return { id, floor, zone, no: +no, type, dist: +dist };
}).sort((a, b) => a.zone.localeCompare(b.zone) || a.no - b.no);

const load = () => {
  try { return JSON.parse(localStorage.getItem(DB_KEY)) ?? { employees: {}, reservations: [], nextId: 1 }; } catch { return { employees: {}, reservations: [], nextId: 1 }; }
};
const save = (db) => localStorage.setItem(DB_KEY, JSON.stringify(db));

async function hash(password, salt) {
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const newSalt = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

const publicUser = (empNo, e) => ({ empNo, name: e.name, mustChange: false });

function currentUser(db) {
  const empNo = localStorage.getItem(SESSION_KEY);
  const e = empNo && db.employees[empNo];
  if (!e) throw new Fail(401, '로그인이 필요해요.');
  return { empNo, e };
}

const active = (db) => db.reservations.filter((r) => !r.cancelled);

function occupancy(db, date) {
  if (!isRealDate(date)) throw new Fail(400, '날짜를 확인해 주세요.');
  const taken = {};
  for (const r of active(db)) {
    if (r.date !== date) continue;
    for (let h = r.start; h < r.end; h++) (taken[r.space] ??= []).push(h);
  }
  return taken;
}

export async function handle(method, path, body) {
  const [route, query = ''] = path.split('?');
  const db = load();

  if (method === 'GET' && route === '/config') return { ai: false };

  if (method === 'POST' && route === '/login') {
    const empNo = String(body?.empNo ?? '').trim();
    const password = String(body?.password ?? '');
    if (!empNo) throw new Fail(401, '사번 또는 비밀번호가 맞지 않아요.');
    const found = db.employees[empNo];
    if (found) {
      if (await hash(password, found.salt) !== found.hash) throw new Fail(401, '사번 또는 비밀번호가 맞지 않아요.');
    } else {
      // 처음 쓰는 사번은 입력한 비밀번호로 이 브라우저에 새로 등록한다.
      if (password.length < MIN_PASSWORD) throw new Fail(400, `처음 쓰는 사번이에요. 비밀번호를 ${MIN_PASSWORD}자 이상으로 정해 주세요.`);
      const salt = newSalt();
      db.employees[empNo] = { name: empNo, salt, hash: await hash(password, salt) };
      save(db);
    }
    localStorage.setItem(SESSION_KEY, empNo);
    return publicUser(empNo, db.employees[empNo]);
  }

  if (method === 'POST' && route === '/logout') {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }

  const { empNo, e } = currentUser(db);

  if (method === 'GET' && route === '/me') return publicUser(empNo, e);

  if (method === 'POST' && route === '/password') {
    const next = String(body?.next ?? '');
    if (await hash(String(body?.current ?? ''), e.salt) !== e.hash) throw new Fail(400, '현재 비밀번호가 맞지 않아요.');
    if (next.length < MIN_PASSWORD) throw new Fail(400, `새 비밀번호는 ${MIN_PASSWORD}자 이상이어야 해요.`);
    e.salt = newSalt();
    e.hash = await hash(next, e.salt);
    save(db);
    return publicUser(empNo, e);
  }

  if (method === 'GET' && route === '/spaces') return SPACES;
  if (method === 'GET' && route === '/occupancy') return occupancy(db, new URLSearchParams(query).get('date'));

  if (method === 'GET' && route === '/reservations/mine') {
    const now = seoulNow();
    return active(db)
      .filter((r) => r.empNo === empNo && (r.date > now.date || (r.date === now.date && r.end > now.hour)))
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
      .map(({ empNo: _, ...r }) => r);
  }

  if (method === 'POST' && route === '/reservations') {
    const { space, date, start, end } = body ?? {};
    const name = String(body?.name ?? '').trim();
    const plate = String(body?.plate ?? '').trim();
    if (!name || !plate || name.length > 30 || plate.length > 20) throw new Fail(400, '이름과 차량번호를 확인해 주세요.');
    if (!isRealDate(date) || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end <= start) {
      throw new Fail(400, '날짜와 시간을 다시 골라 주세요.');
    }
    if (!SPACES.some((s) => s.id === space)) throw new Fail(400, '없는 자리예요.');
    const now = seoulNow();
    if (date < now.date || (date === now.date && start < now.hour)) throw new Fail(400, '이미 지난 시간이에요. 시간을 다시 골라 주세요.');
    const clash = active(db).some((r) => r.space === space && r.date === date && r.start < end && start < r.end);
    if (clash) throw new Fail(409, '방금 다른 분이 이 시간에 예약했어요. 다른 자리를 골라 주세요.');
    const r = { id: db.nextId++, space, date, start, end, name, plate, empNo };
    db.reservations.push(r);
    save(db);
    const { empNo: _, ...pub } = r;
    return pub;
  }

  const del = route.match(/^\/reservations\/(\d+)$/);
  if (method === 'DELETE' && del) {
    const r = active(db).find((x) => x.id === Number(del[1]));
    const now = seoulNow();
    if (!r) throw new Fail(404, '이미 취소되었거나 없는 예약이에요.');
    if (r.empNo !== empNo) throw new Fail(403, '본인 예약만 취소할 수 있어요.');
    if (r.date < now.date || (r.date === now.date && r.end <= now.hour)) throw new Fail(409, '이미 끝난 예약은 취소할 수 없어요.');
    r.cancelled = true;
    save(db);
    return null;
  }

  throw new Fail(404, '없는 주소예요.');
}
