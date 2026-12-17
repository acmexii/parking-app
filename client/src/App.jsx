import { useCallback, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from './api.js';
import { today, tomorrow } from './lib.js';
import Confirm from './views/Confirm.jsx';
import Home from './views/Home.jsx';
import Login from './views/Login.jsx';
import New from './views/New.jsx';
import Password from './views/Password.jsx';

const TITLES = { home: '내 예약', new: '새 예약', confirm: '자리 예약' };
const NO_ASK = { text: '', condition: null, error: '' };
const firstFilter = () => ({ date: tomorrow(), start: 9, end: 18, type: '전체' });

export default function App() {
  const [user, setUser] = useState(undefined); // undefined: 확인 중, null: 로그아웃
  const [initialPassword, setInitialPassword] = useState('');
  const [ai, setAi] = useState(false);
  const [spaces, setSpaces] = useState(null);
  const [view, setView] = useState('home');
  const [from, setFrom] = useState('home');
  const [pick, setPick] = useState(null);
  const [filter, setFilter] = useState(firstFilter);
  const [ask, setAsk] = useState(NO_ASK);
  const [notice, setNotice] = useState('');

  const reset = useCallback(() => {
    setUser(null); setSpaces(null); setView('home'); setPick(null); setAsk(NO_ASK); setFilter(firstFilter()); setInitialPassword('');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(reset);
    api.get('/me').then(setUser).catch((x) => {
      setUser(null);
      if (x.status !== 401) setNotice('서버에 연결하지 못했어요.');
    });
    api.get('/config').then((c) => setAi(c.ai)).catch(() => {});
  }, [reset]);

  const ready = user && !user.mustChange;
  useEffect(() => {
    if (!ready) return;
    api.get('/spaces').then((list) => { setSpaces(list); setNotice(''); })
      .catch(() => setNotice('예약 현황을 불러오지 못했어요. 새로 고침해 주세요.'));
  }, [ready]);

  useEffect(() => { window.scrollTo?.(0, 0); }, [view]);

  if (user === undefined) return null;

  const title = !user ? '로그인' : user.mustChange ? '비밀번호 변경' : TITLES[view];
  const openConfirm = (p, origin) => { setPick(p); setFrom(origin); setView('confirm'); };

  async function logout() {
    await api.post('/logout').catch(() => {});
    reset();
  }

  return (
    <>
      <header>
        <div>
          {ready && view !== 'home' && (
            <button id="back" type="button" aria-label="뒤로" onClick={() => setView(view === 'confirm' ? from : 'home')}>←</button>
          )}
          <h1 id="title">{title}</h1>
          {user && (user.mustChange || view === 'home') && <button id="logout" type="button" onClick={logout}>로그아웃</button>}
        </div>
      </header>
      <div id="notice">{notice && <p>{notice}</p>}</div>

      {!user && <Login onLogin={(u, password) => { setNotice(''); setInitialPassword(u.mustChange ? password : ''); setUser(u); }} />}
      {user?.mustChange && <Password initial={initialPassword} onDone={(u) => { setInitialPassword(''); setUser(u); }} />}

      {ready && spaces && view === 'home' && (
        <Home ai={ai} spaces={spaces} ask={ask} setAsk={setAsk}
          onPick={(p) => openConfirm(p, 'home')}
          onNew={() => { if (filter.date < today()) setFilter((f) => ({ ...f, date: tomorrow() })); setView('new'); }} />
      )}
      {ready && spaces && view === 'new' && (
        <New spaces={spaces} filter={filter} setFilter={setFilter} onPick={(p) => openConfirm(p, 'new')} />
      )}
      {ready && spaces && view === 'confirm' && (
        <Confirm user={user} space={spaces.find((s) => s.id === pick.id)} pick={pick}
          onBooked={() => { setAsk(NO_ASK); setView('home'); }} />
      )}
    </>
  );
}
