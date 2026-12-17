export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

const STATIC = import.meta.env.MODE === 'static';

/** 정적 빌드(GitHub Pages)에서는 서버 대신 브라우저 저장소를 쓴다. */
async function localRequest(method, path, body) {
  const { handle } = await import('./localApi.js');
  try {
    return await handle(method, path, body);
  } catch (x) {
    if (x.status === undefined) throw x;
    if (x.status === 401 && path !== '/login') onUnauthorized();
    throw new ApiError(x.status, x.message);
  }
}

async function request(method, path, body) {
  if (STATIC) return localRequest(method, path, body);
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    // 로그인 시도 자체의 401 은 세션 만료가 아니다.
    if (res.status === 401 && path !== '/login') onUnauthorized();
    throw new ApiError(res.status, data?.error ?? '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body = {}) => request('POST', path, body),
  del: (path) => request('DELETE', path),
};
