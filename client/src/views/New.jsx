import { usePoll } from '../hooks.js';
import { busy, pad, pastRange, today, TYPES } from '../lib.js';

const hours = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export default function New({ spaces, filter, setFilter, onPick }) {
  const { date, start, end, type } = filter;
  const { data: taken, error } = usePoll(`/occupancy?date=${date}`);
  const bad = end <= start;
  const past = pastRange(date, start);
  const unknown = bad || past || !taken;
  const set = (patch) => setFilter((f) => ({ ...f, ...patch }));

  return (
    <main id="vNew" className="wrap">
      <div className="when-box">
        <div>
          <label htmlFor="fDate">날짜</label>
          <input type="date" id="fDate" min={today()} value={date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
        </div>
        <div>
          <label htmlFor="fStart">시작</label>
          <select id="fStart" value={start} onChange={(e) => {
            const s = Number(e.target.value);
            set({ start: s, end: end <= s ? Math.min(24, s + 1) : end });
          }}>
            {hours(0, 23).map((h) => <option key={h} value={h}>{pad(h)}:00</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="fEnd">종료</label>
          <select id="fEnd" value={end} onChange={(e) => set({ end: Number(e.target.value) })}>
            {hours(1, 24).map((h) => <option key={h} value={h}>{pad(h)}:00</option>)}
          </select>
        </div>
      </div>
      {bad && <p className="err">종료 시각은 시작보다 늦어야 해요.</p>}
      <div className="chips">
        {['전체', ...TYPES].map((t) => (
          <button type="button" key={t} aria-pressed={t === type} onClick={() => set({ type: t })}>{t}</button>
        ))}
      </div>
      <div className="legend">
        <span style={{ '--c': 'var(--brand)' }}>일반</span><span style={{ '--c': '#b45309' }}>경차</span>
        <span style={{ '--c': '#15803d' }}>전기차</span><span style={{ '--c': '#2563eb' }}>장애인</span>
        <span style={{ '--c': 'transparent', opacity: 0.8 }}>회색 = 이미 예약됨</span>
      </div>
      <div id="zones">
        {past && !bad && <p className="err">이미 지난 시간은 예약할 수 없어요.</p>}
        {error && <p className="err">예약 현황을 불러오지 못했어요.</p>}
        {['A', 'B'].map((z) => {
          const list = spaces.filter((s) => s.zone === z);
          const free = unknown ? '-' : list.filter((s) => !busy(taken, s.id, start, end)).length;
          return (
            <section className="card zone" key={z}>
              <h3>{z} 구역 <small>B1 · 빈 자리 {free}/{list.length}</small></h3>
              <div className="exit">출구 방향</div>
              <div className="grid">
                {list.map((s) => {
                  const off = unknown || busy(taken, s.id, start, end);
                  const dim = type !== '전체' && s.type !== type;
                  return (
                    <button type="button" key={s.id} className={`sp t-${s.type}${dim ? ' dim' : ''}`} disabled={off}
                      aria-label={`${s.id} ${s.type} 출구 ${s.dist}미터 ${off ? '예약 불가' : '예약 가능'}`}
                      onClick={() => onPick({ id: s.id, date, start, end })}>
                      <b>{s.id}</b><i>{s.type} · {s.dist}m</i>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
