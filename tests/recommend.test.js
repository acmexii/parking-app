import OpenAI from 'openai';
import { describe, expect, it, vi } from 'vitest';
import { login, setup } from './helpers.js';

const parsed = { date: '2026-12-17', start: 14, end: 17, type: '전기차', zone: null, summary: '내일 14시부터 3시간' };
const fakeAi = (impl = async () => ({ status: 'completed', output_parsed: parsed })) =>
  ({ responses: { parse: vi.fn(impl) } });
const ask = (agent, text = '내일 오후 2시부터 3시간, 전기차') => agent.post('/api/recommend').send({ text });

describe('말로 예약', () => {
  it('키가 없으면 기능이 꺼져 있다고 알린다', async () => {
    const { app } = setup();
    const a = await login(app);
    expect((await a.get('/api/config')).body).toEqual({ ai: false });
    await ask(a).expect(404);
  });

  it('조건을 읽어 돌려주고, 사번·이름은 보내지 않는다', async () => {
    const ai = fakeAi();
    const { app } = setup({ ai });
    const a = await login(app);
    expect((await a.get('/api/config')).body).toEqual({ ai: true });
    expect((await ask(a).expect(200)).body).toEqual(parsed);

    const [params] = ai.responses.parse.mock.calls[0];
    expect(params.model).toBe('gpt-6-luna');
    expect(params.input).toContain('2026-12-16 (수요일), 현재 시각 10:30');
    expect(params.input).not.toMatch(/E001|김하나/);
  });

  it('실제 SDK 가 만드는 요청과 응답 해석이 맞다(네트워크만 가짜)', async () => {
    let sent;
    const fetch = async (url, init) => {
      sent = { url: String(url), body: JSON.parse(init.body) };
      return new Response(JSON.stringify({
        id: 'resp_test', object: 'response', status: 'completed', model: 'gpt-6-luna',
        output: [{ type: 'message', id: 'msg_test', role: 'assistant', status: 'completed',
          content: [{ type: 'output_text', text: JSON.stringify(parsed), annotations: [] }] }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const { app } = setup({ ai: new OpenAI({ apiKey: 'test-key', fetch }) });
    expect((await ask(await login(app)).expect(200)).body).toEqual(parsed);

    expect(sent.url).toMatch(/\/v1\/responses$/);
    expect(sent.body.store).toBe(false);
    expect(sent.body.reasoning).toEqual({ effort: 'low' });
    expect(sent.body.text.format).toMatchObject({ type: 'json_schema', name: 'parking_request', strict: true });
    expect(sent.body.text.format.schema.required).toEqual(['date', 'start', 'end', 'type', 'zone', 'summary']);
  });

  it('OPENAI_MODEL 로 모델을 바꿀 수 있다', async () => {
    const ai = fakeAi();
    const { app } = setup({ ai, model: 'other-model' });
    await ask(await login(app)).expect(200);
    expect(ai.responses.parse.mock.calls[0][0].model).toBe('other-model');
  });

  it.each([
    ['거절', { status: 'completed', output_parsed: null }],
    ['중간에 끊긴', { status: 'incomplete', output_parsed: parsed }],
    ['거꾸로 된 시간', { status: 'completed', output_parsed: { ...parsed, start: 17, end: 14 } }],
    ['없는 날짜', { status: 'completed', output_parsed: { ...parsed, date: '2026-02-30' } }],
  ])('%s 응답은 422', async (_, response) => {
    const { app } = setup({ ai: fakeAi(async () => response) });
    await ask(await login(app)).expect(422);
  });

  it('API 오류는 안내 문구로 바꾼다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = (error) => setup({ ai: fakeAi(async () => { throw error; }) }).app;
    const rateLimit = (code) => new OpenAI.RateLimitError(429, { code }, 'slow', new Headers());
    await ask(await login(failing(rateLimit('rate_limit_exceeded')))).expect(429);
    await ask(await login(failing(rateLimit('insufficient_quota')))).expect(502);
    const res = await ask(await login(failing(new Error('secret detail')))).expect(502);
    expect(res.body.error).not.toContain('secret detail');
  });

  it('한 사람이 1분에 10번까지만 부를 수 있다', async () => {
    const ai = fakeAi();
    const { app } = setup({ ai });
    const a = await login(app);
    for (let i = 0; i < 10; i++) await ask(a).expect(200);
    await ask(a).expect(429);
    await ask(await login(app, 'E002')).expect(200);
    expect(ai.responses.parse).toHaveBeenCalledTimes(11);
  });
});
