// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../client/src/App.jsx';
import { recommend } from '../client/src/lib.js';

function serve(ai) {
  const routes = {
    '/api/me': { empNo: 'E001', name: '김하나', mustChange: false },
    '/api/config': { ai },
    '/api/spaces': [{ id: 'A-07', floor: 'B1', zone: 'A', no: 7, type: '일반', dist: 22 }],
    '/api/reservations/mine': [],
  };
  vi.stubGlobal('fetch', vi.fn(async (url) => new Response(JSON.stringify(routes[url]), { status: 200 })));
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('말로 예약 입력창', () => {
  it('서버에 키가 없으면 숨긴다', async () => {
    serve(false);
    render(<App />);
    await screen.findByText('예정된 예약이 없어요.');
    expect(screen.queryByLabelText('어떤 자리가 필요하세요?')).toBeNull();
    expect(screen.queryByRole('button', { name: '추천' })).toBeNull();
  });

  it('키가 있으면 보인다', async () => {
    serve(true);
    render(<App />);
    expect(await screen.findByLabelText('어떤 자리가 필요하세요?')).toBeTruthy();
  });
});

describe('추천 규칙', () => {
  const s = (id, type, dist, zone = id[0]) => ({ id, type, dist, zone });
  const spaces = [s('A-01', '장애인', 10), s('B-01', '전기차', 10), s('A-03', '경차', 16), s('A-07', '일반', 22), s('B-09', '일반', 22), s('B-10', '일반', 25)];
  const ids = (list) => list.map((x) => x.id);

  it('차종이 없으면 일반·경차에서 출구에 가까운 빈 자리 3개', () => {
    expect(ids(recommend(spaces, {}, { start: 9, end: 11 }))).toEqual(['A-03', 'A-07', 'B-09']);
    expect(ids(recommend(spaces, { 'A-03': [10], 'A-07': [11] }, { start: 9, end: 11 }))).toEqual(['A-07', 'B-09', 'B-10']);
  });

  it('차종과 구역을 따른다', () => {
    expect(ids(recommend(spaces, {}, { start: 9, end: 11, type: '전기차' }))).toEqual(['B-01']);
    expect(ids(recommend(spaces, {}, { start: 9, end: 11, zone: 'B' }))).toEqual(['B-09', 'B-10']);
  });
});
