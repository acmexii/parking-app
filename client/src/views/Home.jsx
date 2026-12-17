import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { usePoll } from '../hooks.js';
import { fmtDate, fmtTime } from '../lib.js';
import Ask from './Ask.jsx';

/** 두 번 눌러야 취소된다. */
function CancelButton({ id, onCancelled }) {
  const [state, setState] = useState('idle');

  useEffect(() => {
    if (state !== 'armed') return undefined;
    const timer = setTimeout(() => setState('idle'), 4000);
    return () => clearTimeout(timer);
  }, [state]);

  async function click() {
    if (state === 'idle' || state === 'failed') return setState('armed');
    setState('sending');
    try {
      await api.del(`/reservations/${id}`);
      await onCancelled();
    } catch {
      setState('failed');
    }
  }

  const label = { idle: '예약 취소', armed: '한 번 더 누르면 취소돼요', sending: '취소하는 중…', failed: '취소 실패 · 다시 시도' }[state];
  return (
    <button type="button" className={`cancel${state === 'armed' || state === 'sending' ? ' arm' : ''}`}
      disabled={state === 'sending'} onClick={click}>{label}</button>
  );
}

export default function Home({ ai, spaces, ask, setAsk, onPick, onNew }) {
  const { data: mine, error, reload } = usePoll('/reservations/mine');
  const types = Object.fromEntries(spaces.map((s) => [s.id, s.type]));

  return (
    <>
      <main id="vHome" className="wrap">
        {ai && <Ask ask={ask} setAsk={setAsk} spaces={spaces} onPick={onPick} />}
        <h2>예정된 예약</h2>
        <div id="mine">
          {!mine && <p className="empty">{error ? '내 예약을 불러오지 못했어요.' : '불러오는 중…'}</p>}
          {mine?.length === 0 && <p className="empty">예정된 예약이 없어요.</p>}
          {mine?.map((r) => (
            <article className="card res" key={r.id}>
              <div className="top"><h3>{r.space}</h3><span className="pill">{types[r.space]}</span></div>
              <p className="when">{fmtDate(r.date)} {fmtTime(r.start, r.end)}</p>
              <p className="who">{r.name} · {r.plate}</p>
              <CancelButton id={r.id} onCancelled={reload} />
            </article>
          ))}
        </div>
      </main>
      <div className="foot"><button type="button" className="btn" id="newBtn" onClick={onNew}>새 예약하기</button></div>
    </>
  );
}
