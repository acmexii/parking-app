import { useState } from 'react';
import { api } from '../api.js';

export default function Password({ initial, onDone }) {
  const [current, setCurrent] = useState(initial);
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (next !== again) return setError('새 비밀번호가 서로 달라요.');
    try {
      onDone(await api.post('/password', { current, next }));
    } catch (x) {
      setError(x.status ? x.message : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
  }

  const field = (id, label, value, set, autoComplete) => (
    <div className="f">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="password" autoComplete={autoComplete} required value={value} onChange={(e) => set(e.target.value)} />
    </div>
  );

  return (
    <>
      <main className="wrap">
        <p className="hint">처음 로그인하셨어요. 새 비밀번호(8자 이상)를 정해 주세요.</p>
        <form id="pwForm" onSubmit={submit}>
          {!initial && field('current', '현재 비밀번호', current, setCurrent, 'current-password')}
          {field('next', '새 비밀번호', next, setNext, 'new-password')}
          {field('again', '새 비밀번호 확인', again, setAgain, 'new-password')}
          {error && <p className="err" role="alert">{error}</p>}
        </form>
      </main>
      <div className="foot"><button className="btn" form="pwForm">비밀번호 바꾸기</button></div>
    </>
  );
}
