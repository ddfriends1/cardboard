// Claude에게 보낼 내용 만들기: 역할·답변 규칙(고정) + 현재 탭 전체 카드 + 대화 줄기.
import type { Card, ProjectBundle } from '../types';
import { PROJECT_TYPES } from '../data/projectTypes';
import { outgoingLinks } from '../lib/links';
import { categoryOf } from '../store';

/** 토큰 아끼기: 연결된 카드 한 장 최대 글자 수, 나머지 카드 목록 최대 글자 수 */
const MAX_NEIGHBOR_CHARS = 700;
const MAX_LIST_CHARS = 8_000;
/** '탭 전체' 방식의 상한 */
const MAX_FULL_CHARS = 300_000;
const TRIMMED_BODY = 300;

export function systemPrompt(b: ProjectBundle): string {
  const info = PROJECT_TYPES[b.project.type];
  const prefixes = b.project.categories
    .filter((c) => c.prefix !== 'AI')
    .map((c) => `${c.prefix}=${c.name}`)
    .join(', ');
  return `당신은 ${info.role}입니다. 사용자는 카드 메모 앱 "Cardboard"에서 ${info.label} 프로젝트 "${b.project.name}"를 작업하고 있습니다.
${b.project.description ? `프로젝트 설명: ${b.project.description}\n` : ''}사용자가 보낸 카드와 현재 탭의 카드들을 읽고, 카드 위에 붙일 짧은 답변 카드를 씁니다.

답변 형식 (반드시 지킬 것):
1. 첫 줄은 "# " 뒤에 15자 안팎의 제목.
2. 이어서 핵심을 글머리표("- ")로 3~5줄. 질문이 간단하면 1~2줄로 충분합니다. 한 줄은 짧게.
3. 다른 카드를 가리킬 때는 [[색인]] 형식(예: [[CH-003]])으로 씁니다. 색인은 아래 카드 목록에 있는 것만 씁니다.
4. 요약만으로 전달이 안 되는 내용(예시 대사, 장면 초안, 단계별 풀이, 긴 비교 등)이 있을 때만, 요약 뒤에 "===자세히===" 한 줄을 쓰고 그 아래에 상세 내용을 마크다운으로 간결하게(대략 800자 안에서, 사용자가 긴 글을 요청하면 더 길게) 씁니다. 필요 없으면 쓰지 않습니다.
5. 답변에 새로 카드로 만들어 둘 만한 인물·사건·개념 등이 새로 나왔다면, 맨 끝에 "===카드제안===" 한 줄을 쓰고 한 줄에 하나씩 "접두어|제목|한 줄 설명" 형식으로 최대 5개 적습니다. 접두어는 다음 중에서 고릅니다: ${prefixes}. 이미 있는 카드는 제안하지 않습니다. 없으면 이 부분을 생략합니다.

사용자의 언어(대개 한국어)로 답합니다. 작품·연구의 주인은 사용자이므로, 의견은 제안으로 말하고 사용자의 설정을 존중합니다.`;
}

/** 바로가기는 링크 주소만(파일은 이 컴퓨터의 경로를 빼고 이름만) */
function shortcutLine(c: Card): string {
  if (!c.shortcut) return '';
  return c.shortcut.kind === 'url' ? `바로가기: ${c.shortcut.target}` : `바로가기 파일: ${c.shortcut.target.replace(/\/$/, '').split('/').pop()}`;
}

function cardText(b: ProjectBundle, c: Card, trimmed: boolean): string {
  const cat = categoryOf(b, c);
  const fields = Object.entries(c.fields)
    .filter(([, v]) => v.trim())
    .map(([k, v]) => `${k}: ${v}`)
    .join(' / ');
  let body = c.body.trim();
  if (trimmed && body.length > TRIMMED_BODY) body = body.slice(0, TRIMMED_BODY) + ' …(줄임)';
  const who = c.author === 'claude' ? ' · Claude 답변' : '';
  return [`[${c.index}] (${cat.name}${who}) ${c.title}`, fields, c.source ? `출처: ${c.source}` : '', shortcutLine(c), body]
    .filter(Boolean)
    .join('\n');
}

/** 목록용 한 줄: 색인 · 종류 · 제목(없으면 본문 앞부분) */
export function cardLine(b: ProjectBundle, c: Card): string {
  const head = c.title.trim() || c.body.trim().split('\n')[0] || Object.values(c.fields).find((v) => v.trim()) || '';
  return `[${c.index}] (${categoryOf(b, c).name}) ${head.slice(0, 50)}`;
}

/** 관련 카드 하나를 보낼 때(본문은 필요한 만큼만) */
export function cardBrief(b: ProjectBundle, c: Card, max: number): string {
  const text = cardText(b, c, false);
  return text.length > max ? `${text.slice(0, max)} …` : text;
}

/** 두 카드가 선이나 [[링크]]로 이어진 카드들 */
function neighbors(b: ProjectBundle, ids: Set<string>): Set<string> {
  const out = new Set<string>();
  for (const cv of Object.values(b.canvases))
    for (const e of cv.edges) {
      if (ids.has(e.source)) out.add(e.target);
      if (ids.has(e.target)) out.add(e.source);
    }
  for (const id of ids) if (b.cards[id]) for (const o of outgoingLinks(b.cards[id], b.cards)) out.add(o);
  for (const id of ids) out.delete(id);
  return out;
}

/**
 * 토큰을 아끼기 위해 전부 보내지 않는다:
 * - 보내는 카드와 대화 줄기(skip)는 대화 쪽에 이미 있으므로 여기서는 뺀다.
 * - 직접 연결된 카드는 내용을, 같은 탭의 나머지는 한 줄 목록만 보낸다.
 */
export function tabContext(b: ProjectBundle, tabId: string, focus: string[], skip: Set<string>): { text: string; trimmed: boolean } {
  const tab = b.project.tabs.find((t) => t.id === tabId);
  const empty = (c: Card) => c.author === 'claude' && !c.title && !c.body;
  const onTab = (b.canvases[tabId]?.placements ?? []).map((p) => b.cards[p.cardId]).filter((c) => c && !empty(c));
  const near = neighbors(b, new Set(focus));
  const full = [...near].map((id) => b.cards[id]).filter((c) => c && !skip.has(c.id) && !empty(c)).slice(0, 30);
  const fullIds = new Set(full.map((c) => c.id));
  const rest = onTab.filter((c) => !fullIds.has(c.id) && !skip.has(c.id));

  let trimmed = false;
  let list = rest.map((c) => cardLine(b, c));
  if (list.join('\n').length > MAX_LIST_CHARS) {
    trimmed = true;
    while (list.join('\n').length > MAX_LIST_CHARS) list = list.slice(Math.ceil(list.length / 10));
  }
  const text = [
    `## 현재 탭 "${tab?.name ?? ''}"${tab?.description ? `\n탭 설명: ${tab.description}` : ''}`,
    full.length ? `## 이번 카드와 연결된 카드\n\n${full.map((c) => cardBrief(b, c, MAX_NEIGHBOR_CHARS)).join('\n\n')}` : '',
    list.length ? `## 이 탭의 다른 카드(목록)\n${list.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  return { text, trimmed };
}

/** '탭 전체' 방식: 이 탭의 모든 카드 내용 + 탭 밖의 [[링크]] 카드. 너무 길면 오래된 것부터 줄인다. */
export function fullTabContext(b: ProjectBundle, tabId: string, skip: Set<string>): { text: string; trimmed: boolean } {
  const tab = b.project.tabs.find((t) => t.id === tabId);
  const usable = (c: Card | undefined): c is Card => !!c && !skip.has(c.id) && !(c.author === 'claude' && !c.title && !c.body);
  const onTab = (b.canvases[tabId]?.placements ?? []).map((p) => b.cards[p.cardId]).filter(usable);
  const onTabIds = new Set((b.canvases[tabId]?.placements ?? []).map((p) => p.cardId));
  const linkedIds = new Set<string>();
  for (const c of onTab) for (const id of outgoingLinks(c, b.cards)) if (!onTabIds.has(id)) linkedIds.add(id);
  const linked = [...linkedIds].map((id) => b.cards[id]).filter(usable);
  const ordered = [...onTab].sort((a, c) => a.createdAt.localeCompare(c.createdAt));
  const build = (trimCount: number) =>
    [
      `## 현재 탭 "${tab?.name ?? ''}"의 카드 (${onTab.length}장, 오래된 순)${tab?.description ? `\n탭 설명: ${tab.description}` : ''}`,
      ...ordered.map((c, i) => cardText(b, c, i < trimCount)),
      linked.length ? '## 탭 밖에 있지만 링크된 카드' : '',
      ...linked.map((c) => cardText(b, c, true)),
    ]
      .filter(Boolean)
      .join('\n\n');
  let trimCount = 0;
  let text = build(0);
  while (text.length > MAX_FULL_CHARS && trimCount < ordered.length) {
    trimCount = Math.min(ordered.length, trimCount + Math.max(5, Math.ceil(ordered.length / 10)));
    text = build(trimCount);
  }
  return { text, trimmed: trimCount > 0 };
}

/** 이 카드에서 parentId를 따라 올라가며 대화 줄기를 오래된 순으로 */
export function threadChain(b: ProjectBundle, cardId: string): Card[] {
  const chain: Card[] = [];
  const seen = new Set<string>();
  let cur: Card | undefined = b.cards[cardId];
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.unshift(cur);
    cur = cur.parentId ? b.cards[cur.parentId] : undefined;
  }
  return chain;
}

export interface ParsedAnswer {
  title: string;
  summary: string;
  detail?: string;
  suggestions: { prefix: string; title: string; note: string }[];
}

/** 스트리밍 중에도 부를 수 있게, 미완성 텍스트도 처리한다 */
export function parseAnswer(raw: string): ParsedAnswer {
  let rest = raw;
  let suggestionsRaw = '';
  const si = rest.indexOf('===카드제안===');
  if (si >= 0) {
    suggestionsRaw = rest.slice(si + '===카드제안==='.length);
    rest = rest.slice(0, si);
  }
  let detail: string | undefined;
  const di = rest.indexOf('===자세히===');
  if (di >= 0) {
    detail = rest.slice(di + '===자세히==='.length).trim() || undefined;
    rest = rest.slice(0, di);
  }
  rest = rest.trim();
  let title = '';
  const m = rest.match(/^#\s+(.+)\n?/);
  if (m) {
    title = m[1].trim();
    rest = rest.slice(m[0].length).trim();
  }
  const suggestions = suggestionsRaw
    .split('\n')
    .map((l) => l.trim().replace(/^[-*]\s*/, ''))
    .filter((l) => l.includes('|'))
    .map((l) => {
      const [prefix, t, ...note] = l.split('|');
      return { prefix: prefix.trim(), title: (t ?? '').trim(), note: note.join('|').trim() };
    })
    .filter((s) => s.title);
  return { title, summary: rest, detail, suggestions };
}
