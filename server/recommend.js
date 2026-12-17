import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import * as z from 'zod/v4';
import { isRealDate, seoulNow } from './time.js';
import { HttpError } from './reservations.js';

export const DEFAULT_MODEL = 'gpt-6-luna';
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const Condition = z.object({
  date: z.string().describe('YYYY-MM-DD'),
  start: z.number().int().describe('0-23'),
  end: z.number().int().describe('1-24'),
  type: z.enum(['일반', '경차', '전기차', '장애인']).nullable(),
  zone: z.enum(['A', 'B']).nullable(),
  summary: z.string().describe('어떻게 해석했는지 한국어 한 문장'),
});

export function buildPrompt(text, at) {
  const now = seoulNow(at);
  const weekday = WEEKDAYS[new Date(`${now.date}T00:00:00Z`).getUTCDay()];
  const hhmm = `${String(now.hour).padStart(2, '0')}:${String(now.minute).padStart(2, '0')}`;
  return `당신은 주차 예약 요청을 구조화하는 도우미입니다.
오늘: ${now.date} (${weekday}요일), 현재 시각 ${hhmm}, 시간대 Asia/Seoul.
요청: """${text}"""
규칙:
- 시간은 시 단위 정수. 오후 2시=14, 저녁 7시=19, 정오=12. 분이 있으면 시작은 내림, 종료는 올림.
- "N시간"이면 end=start+N. 종료와 길이가 모두 없으면 시작+2시간. 시작이 없으면 9. end는 최대 24.
- 날짜가 없으면 오늘, 단 시작 시각이 이미 지났으면 내일. "내일","모레","다음 주 월요일","금요일" 등은 오늘 기준으로 계산.
- 차종: 전기차/EV/전기→"전기차", 경차/소형→"경차", 장애인/휠체어→"장애인", 말이 없으면 null.
- 구역: "A구역","B 쪽" 등 명시될 때만.`;
}

const UNREADABLE = '조건을 읽지 못했어요. 날짜와 시간을 조금 더 분명히 적어 주세요.';

export async function readRequest(ai, model, text, at) {
  let response;
  try {
    response = await ai.responses.parse({
      model,
      input: buildPrompt(text, at),
      reasoning: { effort: 'low' },
      text: { format: zodTextFormat(Condition, 'parking_request') },
      max_output_tokens: 4096,
      store: false, // 입력한 문장을 OpenAI 쪽에 응답 기록으로 남기지 않는다.
    });
  } catch (e) {
    // 잔액 부족도 429 로 오지만 기다려서 풀리는 문제가 아니다.
    if (e instanceof OpenAI.RateLimitError && e.code !== 'insufficient_quota') {
      throw new HttpError(429, '요청이 많아요. 잠시 후 다시 시도해 주세요.');
    }
    // 오류 본문에는 키의 일부가 섞일 수 있어 상태와 코드만 남긴다.
    console.error('OpenAI 호출 실패:', e.status ?? '', e.code ?? e.name);
    throw new HttpError(502, '지금은 AI 추천을 쓸 수 없어요. 아래 ‘새 예약하기’로 직접 골라 주세요.');
  }
  const c = response.status === 'completed' ? response.output_parsed : null;
  if (!c || !isRealDate(c.date) || !Number.isInteger(c.start) || !Number.isInteger(c.end) || c.start < 0 || c.end > 24 || c.end <= c.start) {
    throw new HttpError(422, UNREADABLE);
  }
  return { date: c.date, start: c.start, end: c.end, type: c.type ?? null, zone: c.zone ?? null, summary: String(c.summary ?? '').slice(0, 200) };
}

/** 사용자별 1분당 호출 수를 제한한다(메모리 보관). */
export function rateLimiter(clock, max = 10, windowMs = 60_000) {
  const hits = new Map();
  return (key) => {
    const now = clock().getTime();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) return false;
    hits.set(key, [...recent, now]);
    return true;
  };
}
