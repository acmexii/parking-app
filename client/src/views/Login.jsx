import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ onLogin }) {
  const [empNo, setEmpNo] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      onLogin(await api.post('/login', { empNo, password }), password);
    } catch (x) {
      setError(x.status ? x.message : '서버에 연결하지 못했어요.');
      setSending(false);
    }
  }

  return (
    <>
      <main className="wrap">
        {import.meta.env.MODE === 'static' && (
          <p className="hint">시연 버전이에요. 처음 쓰는 사번은 입력한 비밀번호(8자 이상)로 이 브라우저에 등록되고, 예약도 이 브라우저에만 저장돼요.</p>
        )}
        <form id="loginForm" onSubmit={submit}>
          <div className="f">
            <label htmlFor="empNo">사번</label>
            <input id="empNo" autoComplete="username" required value={empNo} onChange={(e) => setEmpNo(e.target.value)} />
          </div>
          <div className="f">
            <label htmlFor="password">비밀번호</label>
            <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="err" role="alert">{error}</p>}
        </form>
      </main>
      <div className="foot"><button className="btn" form="loginForm" disabled={sending}>{sending ? '확인하는 중…' : '로그인'}</button></div>
    </>
  );
}
