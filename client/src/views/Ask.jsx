import { useState } from 'react';
import { api } from '../api.js';
import { usePoll } from '../hooks.js';
import { fmtDate, fmtTime, pastRange, recommend } from '../lib.js';

function Recommendations({ condition: c, spaces, onPick }) {
  const { data: taken } = usePoll(`/occupancy?date=${c.date}`);
  if (pastRange(c.date, c.start)) {
    return (
      <>
        <p className="sum">{c.summary}</p>
        <p className="err">이미 지난 시간이에요. 다른 시간으로 다시 말해 주세요.</p>
      </>
    );
  }
  if (!taken) return <p className="sum">빈 자리를 확인하고 있어요…</p>;
  const recs = recommend(spaces, taken, c);
  return (
    <>
      <p className="sum">
        {fmtDate(c.date)} {fmtTime(c.start, c.end)} · {c.type || '일반·경차'}{c.zone ? ` · ${c.zone}구역` : ''}
        {c.summary && <><br />{c.summary}</>}
      </p>
      {recs.length ? recs.map((s) => (
        <div className="rec" key={s.id}>
          <b>{s.id}</b><span>{s.type} · 출구 {s.dist}m</span>
          <button type="button" onClick={() => onPick({ id: s.id, date: c.date, start: c.start, end: c.end })}>예약하기</button>
        </div>
      )) : <p className="err">이 조건에 맞는 빈 자리가 없어요. 시간이나 차종을 바꿔 보세요.</p>}
    </>
  );
}

/** 말로 예약 입력창. 서버에 API 키가 있을 때만 렌더링된다. */
export default function Ask({ ask, setAsk, spaces, onPick }) {
  const [reading, setReading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const text = ask.text.trim();
    if (!text) return;
    setReading(true);
    setAsk((a) => ({ ...a, condition: null, error: '' }));
    try {
      const condition = await api.post('/recommend', { text });
      setAsk((a) => ({ ...a, condition }));
    } catch (x) {
      setAsk((a) => ({ ...a, error: x.status ? x.message : '조건을 읽지 못했어요. 잠시 후 다시 시도해 주세요.' }));
    } finally {
      setReading(false);
    }
  }

  return (
    <section className="ask">
      <label htmlFor="q">어떤 자리가 필요하세요?</label>
      <form id="askForm" onSubmit={submit}>
        <input id="q" autoComplete="off" maxLength={300} placeholder="내일 오후 2시부터 3시간, 전기차"
          value={ask.text} onChange={(e) => setAsk((a) => ({ ...a, text: e.target.value }))} />
        <button id="askBtn" disabled={reading}>{reading ? '읽는 중…' : '추천'}</button>
      </form>
      <p className="hint">날짜·시간·차종·구역을 말하듯 적으면 AI가 조건을 읽고 출구에 가까운 빈 자리를 골라 드려요.</p>
      <div id="aiOut">
        {reading && <p className="sum">AI가 조건을 읽고 있어요…</p>}
        {ask.error && <p className="err">{ask.error}</p>}
        {ask.condition && <Recommendations condition={ask.condition} spaces={spaces} onPick={onPick} />}
      </div>
    </section>
  );
}
