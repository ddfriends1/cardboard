// 고른 카드들 사이의 숨은 관계를 Claude가 찾아 준다. 토큰을 아끼려고 고른 카드만(길면 줄여서) 보낸다.
import Anthropic from '@anthropic-ai/sdk';
import { useApp } from '../store';
import { PROJECT_TYPES } from '../data/projectTypes';
import { isApp, invoke } from '../platform';
import { cardBrief } from './context';

export interface FoundLink {
  from: string; // 카드 id
  to: string;
  why: string;
  pick: boolean;
}

const MAX_CARDS = 40;

export async function findLinks(ids: string[]): Promise<FoundLink[]> {
  const app = useApp.getState();
  const b = app.bundle;
  const tabId = app.activeTabId;
  if (!b || !tabId) throw new Error('프로젝트를 먼저 여세요');
  const cards = ids.map((i) => b.cards[i]).filter(Boolean).slice(0, MAX_CARDS);
  if (cards.length < 2) throw new Error('카드를 2장 이상 고르세요');
  const index = new Map(cards.map((c) => [c.index, c.id]));
  const chosen = new Set(cards.map((c) => c.id));
  const already = b.canvases[tabId].edges.filter((e) => chosen.has(e.source) && chosen.has(e.target));
  const per = Math.max(200, Math.min(800, Math.floor(12000 / cards.length)));
  const system = `당신은 ${PROJECT_TYPES[b.project.type].role}입니다. 카드 메모 앱의 카드들 사이에서 아직 이어지지 않았지만 실제로 있는 관계(원인·결과, 인물 관계, 대비, 근거, 복선, 순서 등)를 찾습니다.
from→to는 흐름 방향입니다. why는 한 줄(25자 안팎)로 왜 이어지는지 씁니다. 억지 연결은 만들지 않고, 중요한 것부터 최대 ${Math.min(14, cards.length + 4)}개.
반드시 아래 JSON 하나만 출력합니다: {"links":[{"from":"색인","to":"색인","why":"이유"}]}`;
  const prompt = `${b.project.description ? `프로젝트: ${b.project.description}\n\n` : ''}${cards.map((c) => cardBrief(b, c, per)).join('\n\n')}${
    already.length ? `\n\n이미 이어진 쌍(제외): ${already.map((e) => `${b.cards[e.source].index}-${b.cards[e.target].index}`).join(', ')}` : ''
  }`;

  const s = app.settings;
  let raw: string;
  if (s.mode === 'cli') {
    if (!isApp()) throw new Error('Claude 구독은 맥 앱 전용입니다. 설정에서 API 키를 사용하세요.');
    raw = await invoke<string>('claude_cli', { system, prompt });
  } else {
    if (!s.apiKey.trim()) throw new Error('설정에서 API 키를 입력하세요');
    const client = new Anthropic({ apiKey: s.apiKey.trim(), dangerouslyAllowBrowser: true });
    const final = await client.beta.messages
      .stream({
        model: s.model,
        max_tokens: 8000,
        thinking: { type: 'adaptive' },
        output_config: { effort: s.effort },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system,
        messages: [{ role: 'user', content: prompt }],
      })
      .finalMessage();
    if (final.stop_reason === 'refusal') throw new Error('Claude가 답하지 않았습니다');
    raw = final.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
  }
  return parseLinks(raw, index, new Set(already.map((e) => [e.source, e.target].sort().join('|'))));
}

export function parseLinks(raw: string, index: Map<string, string>, taken: Set<string>): FoundLink[] {
  const s = raw.indexOf('{');
  const e = raw.lastIndexOf('}');
  if (s < 0 || e < s) throw new Error('결과를 읽지 못했습니다. 다시 시도하세요');
  const j = JSON.parse(raw.slice(s, e + 1)) as { links?: { from?: string; to?: string; why?: string }[] };
  const clean = (v?: string) => String(v ?? '').replace(/[[\]\s]/g, '').toUpperCase();
  const seen = new Set(taken);
  const out: FoundLink[] = [];
  for (const l of j.links ?? []) {
    const from = index.get(clean(l.from));
    const to = index.get(clean(l.to));
    if (!from || !to || from === to) continue;
    const key = [from, to].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from, to, why: String(l.why ?? ''), pick: true });
  }
  return out;
}
