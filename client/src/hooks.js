import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const INTERVAL = 5000;

/** 5초마다, 그리고 화면으로 돌아올 때 다시 읽는다. data 는 path 가 같을 때만 돌려준다. */
export function usePoll(path) {
  const [state, setState] = useState({ path: null, data: null, error: false });

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api.get(path);
      setState({ path, data, error: false });
    } catch {
      setState((s) => ({ path, data: s.path === path ? s.data : null, error: true }));
    }
  }, [path]);

  useEffect(() => {
    reload();
    const timer = setInterval(reload, INTERVAL);
    const onFocus = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onFocus);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onFocus); };
  }, [reload]);

  const current = state.path === path;
  return { data: current ? state.data : null, error: current && state.error, reload };
}
