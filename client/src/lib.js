// handoff/mvp.html 의 날짜·점유·추천 규칙
export const TYPES = ['일반', '경차', '전기차', '장애인'];
const WD = ['일', '월', '화', '수', '목', '금', '토'];

export const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

// 기기의 시간대와 무관하게 서울 시각을 로컬 Date 로 옮긴다(서버 기준과 맞춘다).
const seoul = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));

export const fmtDate = (s) => `${s} (${WD[parseYmd(s).getDay()]})`;
export const fmtTime = (a, b) => `${pad(a)}:00 ~ ${pad(b)}:00`;
export const today = () => ymd(seoul());
export const tomorrow = () => { const d = seoul(); d.setDate(d.getDate() + 1); return ymd(d); };
export const pastRange = (date, start) => { const t = today(); return date < t || (date === t && start < seoul().getHours()); };

/** taken: { 'A-07': [9, 10], ... } */
export function busy(taken, id, start, end) {
  return (taken[id] ?? []).some((h) => h >= start && h < end);
}

/** 차종을 말하지 않으면 일반·경차에서, 출구에 가까운 빈 자리 3개 */
export function recommend(spaces, taken, c) {
  const allowed = c.type ? [c.type] : ['일반', '경차'];
  return spaces
    .filter((s) => allowed.includes(s.type) && (!c.zone || s.zone === c.zone) && !busy(taken, s.id, c.start, c.end))
    .sort((a, b) => a.dist - b.dist || a.id.localeCompare(b.id))
    .slice(0, 3);
}

export const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장이 막힌 브라우저 */ } },
};
