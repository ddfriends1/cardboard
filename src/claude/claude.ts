// Claude 호출. 카드(들)를 보내면 요약 답변 카드를 만들고 화살표로 잇는다.
import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessageParam, BetaContentBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { useApp, CARD_W } from '../store';
import { uid } from '../lib/id';
import { AI_CATEGORY_ID } from '../data/projectTypes';
import { systemPrompt, tabContext, threadChain, parseAnswer } from './context';
import type { ProjectBundle } from '../types';

const GAP_X = 90;
const GAP_Y = 40;
const UPDATE_EVERY_MS = 120;

export const BATCH_PRESETS = [
  { label: '관계·갈등 정리', prompt: '선택한 카드들 사이의 관계와 갈등을 정리해 줘.' },
  { label: '설정 모순 검사', prompt: '선택한 카드들 사이에 설정이 서로 어긋나는 곳이 있는지 찾아 줘.' },
  { label: '퀴즈 만들기', prompt: '선택한 카드 내용으로 복습용 퀴즈를 만들어 줘. 문제와 답을 함께.' },
  { label: '하나로 요약', prompt: '선택한 카드들을 하나의 흐름으로 요약해 줘.' },
  { label: '다음 전개 제안', prompt: '선택한 카드들을 바탕으로 이어질 전개를 몇 가지 제안해 줘.' },
];

function cardAsTurnText(b: ProjectBundle, id: string): string {
  const c = b.cards[id];
  if (c.author === 'claude') return [c.title ? `# ${c.title}` : '', c.body, c.fullAnswer ? `===자세히===\n${c.fullAnswer}` : ''].filter(Boolean).join('\n');
  const fields = Object.entries(c.fields).filter(([, v]) => v.trim()).map(([k, v]) => `${k}: ${v}`).join(' / ');
  return [`[${c.index}] ${c.title}`.trim(), fields, c.body].filter(Boolean).join('\n');
}

/** API 요청용 대화 목록: 첫 사용자 메시지 앞에 탭 전체 내용(캐시 대상)을 붙인다 */
function buildMessages(b: ProjectBundle, tabId: string, sourceIds: string[], instruction?: string) {
  const { text: ctx, trimmed } = tabContext(b, tabId);
  const turns: { role: 'user' | 'assistant'; text: string }[] = [];

  if (sourceIds.length === 1) {
    for (const c of threadChain(b, sourceIds[0])) {
      const role = c.author === 'claude' ? 'assistant' : 'user';
      const text = cardAsTurnText(b, c.id);
      const last = turns[turns.length - 1];
      if (last && last.role === role) last.text += `\n\n${text}`;
      else turns.push({ role, text });
    }
  } else {
    turns.push({
      role: 'user',
      text: `선택한 카드 ${sourceIds.length}장:\n\n${sourceIds.map((id) => cardAsTurnText(b, id)).join('\n\n---\n\n')}`,
    });
  }
  if (instruction) {
    const last = turns[turns.length - 1];
    if (last?.role === 'user') last.text += `\n\n요청: ${instruction}`;
    else turns.push({ role: 'user', text: `요청: ${instruction}` });
  }
  if (turns[0]?.role !== 'user') turns.unshift({ role: 'user', text: '(이어지는 대화)' });

  const messages: BetaMessageParam[] = turns.map((t, i) => {
    if (i !== 0) return { role: t.role, content: t.text };
    const content: BetaContentBlockParam[] = [
      { type: 'text', text: ctx, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: t.text },
    ];
    return { role: 'user', content };
  });
  return { messages, trimmed };
}

/** 구독 방식: 맥 앱(Tauri)에서 claude 명령을 실행. 브라우저에서는 쓸 수 없다. */
async function runCli(system: string, messages: BetaMessageParam[], onText: (t: string) => void): Promise<string> {
  const tauri = (window as unknown as { __TAURI_INTERNALS__?: { invoke: (cmd: string, args: unknown) => Promise<string> } }).__TAURI_INTERNALS__;
  if (!tauri) throw new Error('Claude 구독 방식은 맥 앱에서만 쓸 수 있습니다. 브라우저에서는 설정에서 API 키 방식을 고르세요.');
  const prompt = messages
    .map((m) => {
      const text = typeof m.content === 'string' ? m.content : (m.content ?? []).map((c) => ('text' in c ? c.text : '')).join('\n\n');
      return `${m.role === 'user' ? '사용자' : 'Claude'}:\n${text}`;
    })
    .join('\n\n');
  const out = await tauri.invoke('claude_cli', { system, prompt });
  onText(out);
  return out;
}

function errorMessage(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'API 키가 올바르지 않습니다. 설정에서 키를 확인하세요.';
  if (e instanceof Anthropic.PermissionDeniedError) return '이 API 키로는 이 모델을 쓸 권한이 없습니다.';
  if (e instanceof Anthropic.NotFoundError) return '모델 이름을 찾을 수 없습니다. 설정에서 모델을 확인하세요.';
  if (e instanceof Anthropic.RateLimitError) return '요청이 너무 많습니다. 잠시 뒤 다시 시도하세요.';
  if (e instanceof Anthropic.BadRequestError) return `요청 오류: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return '인터넷 연결을 확인하세요.';
  if (e instanceof Anthropic.APIError) return `Claude 서버 오류 (${e.status ?? '?'}). 잠시 뒤 다시 시도하세요.`;
  return e instanceof Error ? e.message : String(e);
}

/**
 * 카드(들)를 Claude에게 보낸다.
 * 하나면 그 카드의 대화 줄기를 이어 가고, 여러 개면 일괄 작업으로 한 장의 답변 카드를 만든다.
 */
export async function askClaude(sourceIds: string[], instruction?: string): Promise<void> {
  const app = useApp.getState();
  const b = app.bundle;
  const tabId = app.activeTabId;
  if (!b || !tabId || sourceIds.length === 0) return;
  const { settings } = app;
  if (settings.mode === 'api' && !settings.apiKey.trim()) {
    app.showToast('설정(⚙)에서 Claude API 키를 먼저 넣어 주세요.');
    return;
  }

  // 1) 답변 카드 자리 잡기: 보낸 카드(들) 오른쪽, 이미 답변이 있으면 그 아래
  const canvas = b.canvases[tabId];
  const pos = (id: string) => canvas.placements.find((p) => p.cardId === id) ?? { x: 0, y: 0 };
  const xs = sourceIds.map((id) => pos(id).x);
  const ys = sourceIds.map((id) => pos(id).y);
  const existing = canvas.edges.filter((e) => e.kind === 'conversation' && sourceIds.includes(e.source)).length;
  const x = Math.max(...xs) + CARD_W + GAP_X;
  const y = Math.min(...ys) + existing * (160 + GAP_Y);

  const first = b.cards[sourceIds[0]];
  const threadId = sourceIds.length === 1 ? (first.threadId ?? uid('t')) : uid('t');
  for (const id of sourceIds) if (!b.cards[id].threadId) app.updateCard(id, { threadId, sendToClaude: true });

  const aiId = app.createCard({
    categoryId: AI_CATEGORY_ID,
    x,
    y,
    patch: { author: 'claude', title: '', threadId, parentId: sourceIds.length === 1 ? sourceIds[0] : undefined },
  });
  for (const id of sourceIds) app.addEdge(tabId, id, aiId, 'conversation');
  app.select(aiId);
  app.setStreaming(aiId, true);
  app.setError(aiId, null);

  // 2) 요청
  const fresh = useApp.getState().bundle!;
  const { messages, trimmed } = buildMessages(fresh, tabId, sourceIds, instruction);
  if (trimmed) app.showToast('탭 내용이 많아 오래된 카드 일부를 줄여서 보냈습니다.');
  const system = systemPrompt(fresh);

  let raw = '';
  let lastUpdate = 0;
  const push = (force = false) => {
    if (!force && Date.now() - lastUpdate < UPDATE_EVERY_MS) return;
    lastUpdate = Date.now();
    const p = parseAnswer(raw);
    useApp.getState().updateCard(aiId, { title: p.title, body: p.summary, fullAnswer: p.detail });
  };

  try {
    if (settings.mode === 'cli') {
      raw = await runCli(system, messages, (t) => (raw = t));
    } else {
      const client = new Anthropic({ apiKey: settings.apiKey.trim(), dangerouslyAllowBrowser: true });
      const stream = client.beta.messages.stream({
        model: settings.model,
        max_tokens: 16000,
        thinking: { type: 'adaptive' },
        output_config: { effort: settings.effort },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages,
      });
      for await (const ev of stream) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
          raw += ev.delta.text;
          push();
        }
      }
      const final = await stream.finalMessage();
      if (final.stop_reason === 'refusal') throw new Error('Claude가 이 요청에는 답하지 않았습니다. 표현을 바꿔 다시 시도해 보세요.');
    }
    const p = parseAnswer(raw);
    useApp.getState().updateCard(aiId, {
      title: p.title || 'Claude 답변',
      body: p.summary || raw.trim(),
      fullAnswer: p.detail,
      suggestions: p.suggestions.length ? p.suggestions : undefined,
    });
  } catch (e) {
    push(true);
    const msg = errorMessage(e);
    useApp.getState().setError(aiId, msg);
    if (!raw.trim()) useApp.getState().updateCard(aiId, { title: '답변 실패', body: msg });
  } finally {
    useApp.getState().setStreaming(aiId, false);
  }
}

/** 답변 카드 옆에 이어 쓸 새 카드를 만든다 (대화 줄기 계속) */
export function continueThread(aiId: string): string | null {
  const app = useApp.getState();
  const b = app.bundle;
  const tabId = app.activeTabId;
  if (!b || !tabId) return null;
  const ai = b.cards[aiId];
  const p = b.canvases[tabId].placements.find((pp) => pp.cardId === aiId) ?? { x: 0, y: 0 };
  const id = app.createCard({ x: p.x + CARD_W + GAP_X, y: p.y, patch: { threadId: ai.threadId, parentId: aiId, sendToClaude: true } });
  app.addEdge(tabId, aiId, id, 'conversation');
  app.select(id);
  return id;
}

/** Claude가 제안한 카드를 실제 카드로 만들고 답변 카드와 잇는다 */
export function acceptSuggestion(aiId: string, i: number) {
  const app = useApp.getState();
  const b = app.bundle;
  const tabId = app.activeTabId;
  const ai = b?.cards[aiId];
  const s = ai?.suggestions?.[i];
  if (!b || !tabId || !ai || !s) return;
  const cat = b.project.categories.find((c) => c.prefix === s.prefix) ?? b.project.categories[0];
  const p = b.canvases[tabId].placements.find((pp) => pp.cardId === aiId) ?? { x: 0, y: 0 };
  const n = b.canvases[tabId].edges.filter((e) => e.source === aiId && e.kind === 'link').length;
  const id = app.createCard({ categoryId: cat.id, x: p.x + n * 30, y: p.y + 220 + n * 30, patch: { title: s.title, body: s.note } });
  app.addEdge(tabId, aiId, id, 'link');
  app.updateCard(aiId, { suggestions: ai.suggestions!.filter((_, j) => j !== i) });
}
