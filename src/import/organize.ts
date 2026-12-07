// 불러온 자료를 Claude가 이 프로젝트의 카드로 정리한다.
// 결과는 JSON(요약 + 카드 목록)으로 받아, 사용자가 고른 것만 캔버스에 놓는다.
import Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlockParam, BetaToolUnion } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { useApp, CARD_W } from '../store';
import { PROJECT_TYPES } from '../data/projectTypes';
import { isApp, invoke } from '../platform';
import type { ProjectBundle } from '../types';

export type Source =
  | { kind: 'text'; name: string; text: string; url?: string; note?: string }
  | { kind: 'pdf'; name: string; base64: string }
  | { kind: 'link'; name: string; url: string; note?: string };

export type Mode = 'auto' | 'few' | 'summary';

export interface ProposedCard {
  prefix: string;
  title: string;
  body: string;
  fields: Record<string, string>;
  pick: boolean;
}

export interface Organized {
  title: string;
  summary: string;
  cards: ProposedCard[];
}

const MAX_TEXT = 350_000;

function system(b: ProjectBundle): string {
  const info = PROJECT_TYPES[b.project.type];
  const cats = b.project.categories
    .filter((c) => c.prefix !== 'AI')
    .map((c) => `- ${c.prefix} = ${c.name}${c.fields.length ? ` (속성: ${c.fields.join(', ')})` : ''}`)
    .join('\n');
  return `당신은 ${info.role}입니다. 사용자가 카드 메모 앱 "Cardboard"의 ${info.label} 프로젝트 "${b.project.name}"에 자료를 불러왔습니다.
${b.project.description ? `프로젝트 설명: ${b.project.description}\n` : ''}자료를 읽고 이 프로젝트에 쓸모 있는 카드들로 정리합니다.

쓸 수 있는 카테고리(접두어):
${cats}

규칙:
- 카드 한 장 = 하나의 인물·사건·개념·장면·아이디어 등. 비슷한 것은 합칩니다.
- 제목은 짧게(20자 안팎). 본문은 핵심만 1~5줄(글머리표 "- " 가능). 자료에 없는 내용은 지어내지 않습니다.
- 카테고리 속성은 자료에서 알 수 있는 것만 채웁니다.
- 다른 카드를 가리킬 때는 본문에 [[카드 제목]]으로 씁니다.
- 사용자 언어(대개 한국어)로 씁니다.

반드시 아래 JSON 하나만 출력합니다(설명·코드 블록 표시 없이):
{"title":"자료 제목","summary":"자료 전체 요약 2~4줄","cards":[{"prefix":"접두어","title":"제목","body":"본문","fields":{"속성":"값"}}]}`;
}

function modeText(mode: Mode): string {
  if (mode === 'few') return '가장 중요한 것만 3~6장으로 정리해 주세요.';
  if (mode === 'summary') return '카드는 만들지 말고(cards는 빈 배열), title과 summary만 충실히 써 주세요. summary는 5~10줄.';
  return '자료 분량에 맞게 알아서 정리해 주세요(보통 5~25장).';
}

function parse(raw: string): Organized {
  const s = raw.indexOf('{');
  const e = raw.lastIndexOf('}');
  if (s < 0 || e < s) throw new Error('Claude의 정리 결과를 읽지 못했습니다. 다시 시도하세요');
  const j = JSON.parse(raw.slice(s, e + 1)) as { title?: string; summary?: string; cards?: Partial<ProposedCard>[] };
  return {
    title: String(j.title ?? ''),
    summary: String(j.summary ?? ''),
    cards: (j.cards ?? [])
      .filter((c) => c && (c.title || c.body))
      .map((c) => ({
        prefix: String(c.prefix ?? 'MM').toUpperCase(),
        title: String(c.title ?? ''),
        body: String(c.body ?? ''),
        fields: Object.fromEntries(Object.entries(c.fields ?? {}).map(([k, v]) => [k, String(v ?? '')])),
        pick: true,
      })),
  };
}

export async function organize(source: Source, mode: Mode, extra: string): Promise<Organized> {
  const app = useApp.getState();
  const b = app.bundle;
  if (!b) throw new Error('프로젝트를 먼저 여세요');
  const s = app.settings;
  const sys = system(b);
  const ask = `${modeText(mode)}${extra.trim() ? `\n추가 요청: ${extra.trim()}` : ''}`;

  // 구독 방식(맥 앱): Claude Code로
  if (s.mode === 'cli') {
    if (!isApp()) throw new Error('Claude 구독은 맥 앱 전용입니다. 설정에서 API 키를 사용하세요.');
    if (source.kind === 'pdf') {
      const file = await invoke<string>('write_temp_b64', { name: `${Date.now()}-${source.name.replace(/[^\w.가-힣-]/g, '_')}`, b64: source.base64 });
      return parse(await invoke<string>('claude_cli_file', { system: sys, prompt: `자료: ${source.name}\n\n${ask}`, file }));
    }
    if (source.kind === 'link') throw new Error('구독 방식에서는 링크 내용을 먼저 가져와야 합니다');
    return parse(await invoke<string>('claude_cli', { system: sys, prompt: `자료: ${source.name}\n\n${source.text.slice(0, MAX_TEXT)}\n\n${ask}` }));
  }

  if (!s.apiKey.trim()) throw new Error('설정에서 API 키를 입력하세요');
  const content: BetaContentBlockParam[] = [];
  let tools: BetaToolUnion[] | undefined;
  if (source.kind === 'pdf') {
    content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: source.base64 }, title: source.name });
    content.push({ type: 'text', text: ask });
  } else if (source.kind === 'link') {
    // 앱이 직접 못 읽은 링크: Claude가 서버에서 직접 열어 읽는다
    tools = [{ type: 'web_fetch_20260209', name: 'web_fetch', max_uses: 3 }];
    content.push({ type: 'text', text: `다음 주소의 내용을 web_fetch로 읽고 정리해 주세요: ${source.url}\n\n${ask}` });
  } else {
    content.push({ type: 'text', text: `자료: ${source.name}${source.url ? ` (${source.url})` : ''}\n\n${source.text.slice(0, MAX_TEXT)}` });
    content.push({ type: 'text', text: ask });
  }
  const client = new Anthropic({ apiKey: s.apiKey.trim(), dangerouslyAllowBrowser: true });
  const stream = client.beta.messages.stream({
    model: s.model,
    max_tokens: 32000,
    thinking: { type: 'adaptive' },
    output_config: { effort: s.effort },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: sys,
    ...(tools ? { tools } : {}),
    messages: [{ role: 'user', content }],
  });
  const final = await stream.finalMessage();
  if (final.stop_reason === 'refusal') throw new Error('Claude가 답하지 않았습니다');
  const text = final.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
  return parse(text);
}

/** 고른 카드를 현재 탭에 놓는다: 자료 카드 하나 + 정리된 카드들(자료 카드와 선으로 연결) */
export function placeOrganized(result: Organized, sourceName: string, sourceUrl: string | undefined, center: { x: number; y: number }) {
  const app = useApp.getState();
  const b = app.bundle;
  const tabId = app.activeTabId;
  if (!b || !tabId) return;
  const cats = b.project.categories;
  const byPrefix = (p: string) => cats.find((c) => c.prefix === p && c.prefix !== 'AI') ?? cats[0];
  const srcCat = cats.find((c) => c.prefix === 'SR') ?? cats.find((c) => c.prefix === 'MM') ?? cats[0];
  const picked = result.cards.filter((c) => c.pick);
  const cols = Math.max(1, Math.min(5, Math.ceil(Math.sqrt(picked.length))));
  const gapX = CARD_W + 40;
  const gapY = 200;
  const left = center.x - ((cols - 1) * gapX) / 2 - CARD_W / 2;
  const srcId = app.createCard({
    categoryId: srcCat.id,
    x: center.x - CARD_W / 2,
    y: center.y - gapY - 60,
    patch: { title: result.title || sourceName, body: result.summary, source: sourceUrl ?? sourceName },
  });
  picked.forEach((c, i) => {
    const cat = byPrefix(c.prefix);
    const fields = { ...Object.fromEntries(cat.fields.map((f) => [f, ''])), ...c.fields };
    const id = app.createCard({
      categoryId: cat.id,
      x: left + (i % cols) * gapX,
      y: center.y + Math.floor(i / cols) * gapY,
      patch: { title: c.title, body: c.body, fields, source: sourceUrl ?? sourceName },
    });
    app.addEdge(tabId, srcId, id, 'link');
  });
  app.setEditing(null);
  app.select(srcId);
}
