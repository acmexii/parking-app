import { useState } from 'react';
import { api } from '../api.js';
import { fmtDate, fmtTime, pastRange, store } from '../lib.js';

export default function Confirm({ user, space: s, pick: p, onBooked }) {
  // 공용 PC 에서 남의 정보가 채워지지 않게 사번별로 기억한다.
  const nameKey = `pk_name_${user.empNo}`;
  const plateKey = `pk_plate_${user.empNo}`;
  const [name, setName] = useState(() => store.get(nameKey) || user.name);
  const [plate, setPlate] = useState(() => store.get(plateKey));
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!name.trim() || !plate.trim()) return;
    if (pastRange(p.date, p.start)) return setError('이미 지난 시간이에요. 시간을 다시 골라 주세요.');
    setSending(true);
    setError('');
    store.set(nameKey, name.trim());
    store.set(plateKey, plate.trim());
    try {
      await api.post('/reservations', { space: p.id, date: p.date, start: p.start, end: p.end, name, plate });
      onBooked();
    } catch (x) {
      setError(x.status ? x.message : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      setSending(false);
    }
  }

  return (
    <>
      <main id="vConfirm" className="wrap">
        <div className="card pick">
          <div className="top"><h3>{s.id}</h3><span className="pill">{s.type}</span></div>
          <p>{fmtDate(p.date)}</p><p>{fmtTime(p.start, p.end)}</p>
          <p className="meta">{s.floor} {s.zone}구역 · 출구까지 {s.dist}m</p>
        </div>
        <form id="cfForm" onSubmit={submit}>
          <div className="f">
            <label htmlFor="cfName">이름</label>
            <input id="cfName" placeholder="이름 입력" autoComplete="name" maxLength={30} required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="f">
            <label htmlFor="cfPlate">차량번호</label>
            <input id="cfPlate" placeholder="예: 12가 3456" maxLength={20} required value={plate} onChange={(e) => setPlate(e.target.value)} />
          </div>
          {error && <p className="err" id="cfErr" role="alert">{error}</p>}
        </form>
      </main>
      <div className="foot"><button className="btn" id="cfBtn" form="cfForm" disabled={sending}>{sending ? '예약하는 중…' : '예약 확정'}</button></div>
    </>
  );
}
