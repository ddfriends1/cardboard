// 불러온 자료를 Claude가 이 프로젝트의 카드로 정리한다.
// 결과는 JSON(요약 + 카드 목록)으로 받아, 사용자가 고른 것만 캔버스에 놓는다.
import Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlockParam, BetaToolUnion } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { useApp, CARD_W } from '../store';
import { PROJECT_TYPES } from '../data/projectTypes';
import { cardLine } from '../claude/context';
import { anchorAt, curvePath, nearestPair, samplePath, type Rect } from '../lib/geometry';
import { isApp, invoke } from '../platform';
import type { Card, ProjectBundle } from '../types';

export type Source =
  | { kind: 'text'; name: string; text: string; url?: string; note?: string }
  | { kind: 'pdf'; name: string; base64: string }
  | { kind: 'link'; name: string; url: string; note?: string };

export type Mode = 'auto' | 'few' | 'summary';

export interface ProposedCard {
  /** 정리 결과 안에서만 쓰는 번호(연결 표시용) */
  id: string;
  prefix: string;
  title: string;
  body: string;
  fields: Record<string, string>;
  pick: boolean;
}

export interface ProposedLink {
  /** 새 카드 번호(c1…) 또는 기존 카드 색인 */
  from: string;
  to: string;
  why: string;
}

export interface Organized {
  title: string;
  summary: string;
  cards: ProposedCard[];
  links: ProposedLink[];
}

/** 기존 카드와도 이을 수 있게 알려 주는 짧은 목록(토큰을 위해 상한) */
function existingList(b: ProjectBundle): string {
  const list = Object.values(b.cards).filter((c) => c.author !== 'claude').map((c) => cardLine(b, c));
  let out = '';
  for (const l of list.slice(-80).reverse()) {
    if (out.length + l.length > 3000) break;
    out += l + '\n';
  }
  return out;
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
- 본문에는 [[ ]] 링크를 쓰지 않고, 관계는 links에만 적습니다.
- links: 카드 사이의 실제 관계(원인·결과, 인물 관계, 소속, 근거, 순서 등)를 빠짐없이 적습니다. from→to는 흐름 방향(원인→결과, 앞→뒤, 상위→하위)입니다. why는 12자 안팎. 억지 연결은 만들지 않습니다. 카드 하나에 연결이 4개를 넘지 않게 합니다.
- 아래 '기존 카드'와 관계가 있으면 links의 from/to에 그 색인(예: CH-001)을 써도 됩니다.
- 사용자 언어(대개 한국어)로 씁니다.

${existingList(b) ? `\n기존 카드:\n${existingList(b)}` : ''}
반드시 아래 JSON 하나만 출력합니다(설명·코드 블록 표시 없이):
{"title":"자료 제목","summary":"자료 전체 요약 2~4줄","cards":[{"id":"c1","prefix":"접두어","title":"제목","body":"본문","fields":{"속성":"값"}}],"links":[{"from":"c1","to":"c2","why":"관계"}]}`;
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
  const j = JSON.parse(raw.slice(s, e + 1)) as { title?: string; summary?: string; cards?: Partial<ProposedCard>[]; links?: Partial<ProposedLink>[] };
  const result: Organized = {
    title: String(j.title ?? ''),
    summary: String(j.summary ?? ''),
    cards: (j.cards ?? [])
      .filter((c) => c && (c.title || c.body))
      .map((c, i) => ({
        id: String(c.id ?? `c${i + 1}`),
        prefix: String(c.prefix ?? 'MM').toUpperCase(),
        title: String(c.title ?? ''),
        body: String(c.body ?? ''),
        fields: Object.fromEntries(Object.entries(c.fields ?? {}).map(([k, v]) => [k, String(v ?? '')])),
        pick: true,
      })),
    links: (j.links ?? []).filter((l) => l && l.from && l.to && l.from !== l.to).map((l) => ({ from: String(l.from), to: String(l.to), why: String(l.why ?? '') })),
  };
  result.cards = uniqueIds(result.cards);
  return result;
}

/** 같은 번호가 두 번 오면 배치가 깨지므로 겹치는 번호는 새로 붙인다 */
export function uniqueIds<T extends { id: string }>(cards: T[]): T[] {
  const seen = new Set<string>();
  return cards.map((c, i) => {
    let id = c.id;
    for (let n = i + 1; seen.has(id); n++) id = `x${n}`;
    seen.add(id);
    return { ...c, id };
  });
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

const ROW_H = 230;
const GAP = 44;
const PER_ROW = 8;
/** 층을 건너뛰는 선이 지나갈 빈 통로의 너비 */
const LANE = 50;

/** 배치 결과: 카드 id → 가운데 x(전체 중심 0 기준)와 위에서부터의 y */
export type Layout = Map<string, { x: number; y: number }>;

/**
 * 연결 관계에 따라 층을 나눠 배치: 앞(원인·상위) 카드가 위, 뒤(결과·하위) 카드가 아래.
 * 여러 층을 건너뛰는 선은 중간 층에 빈 통로를 잡아 카드를 가로지르지 않게 하고,
 * 층 안의 순서와 가로 위치는 이어진 카드 쪽으로 당겨서 정한다.
 * rootId(자료 카드)는 맨 위에 두고, 들어오는 연결이 없는 카드와 잇는다.
 */
export function layoutGraph(rootId: string, ids: string[], links: [string, string][]): Layout {
  const parents = new Map<string, string[]>(ids.map((i) => [i, []]));
  const children = new Map<string, string[]>(ids.map((i) => [i, []]));
  for (const [a, b] of links) {
    children.get(a)!.push(b);
    parents.get(b)!.push(a);
  }
  // 1) 층 = 부모 중 가장 아래 층 + 1 (맞물린 고리는 한 곳을 끊는다)
  const depth = new Map<string, number>();
  const waiting = new Map(ids.map((i) => [i, parents.get(i)!.length]));
  const queue = ids.filter((i) => waiting.get(i) === 0);
  while (depth.size < ids.length) {
    if (!queue.length) queue.push(ids.filter((i) => !depth.has(i)).sort((a, b) => waiting.get(a)! - waiting.get(b)!)[0]);
    const cur = queue.shift()!;
    if (depth.has(cur)) continue;
    const above = parents.get(cur)!.filter((p) => depth.has(p)).map((p) => depth.get(p)!);
    depth.set(cur, above.length ? Math.max(...above) + 1 : 1);
    for (const next of children.get(cur)!) {
      waiting.set(next, waiting.get(next)! - 1);
      if (waiting.get(next) === 0 && !depth.has(next)) queue.push(next);
    }
  }
  depth.set(rootId, 0);
  const all: [string, string][] = [...links, ...ids.filter((i) => !parents.get(i)!.length).map((i) => [rootId, i] as [string, string])];

  // 3) 층을 건너뛰는 선에는 중간 층마다 빈 통로(가짜 점)를 둔다
  const layers: string[][] = [];
  const near = new Map<string, string[]>();
  const add = (id: string, d: number) => {
    (layers[d] ??= []).push(id);
    near.set(id, []);
  };
  for (const id of [rootId, ...ids]) add(id, depth.get(id)!);
  let lane = 0;
  for (const [a, b] of all) {
    const from = Math.min(depth.get(a)!, depth.get(b)!);
    const to = Math.max(depth.get(a)!, depth.get(b)!);
    let prev = depth.get(a)! <= depth.get(b)! ? a : b;
    const last = prev === a ? b : a;
    for (let d = from + 1; d < to; d++) {
      const dummy = `·${lane++}`;
      add(dummy, d);
      near.get(prev)!.push(dummy);
      near.get(dummy)!.push(prev);
      prev = dummy;
    }
    if (prev !== last) {
      near.get(prev)!.push(last);
      near.get(last)!.push(prev);
    }
  }
  const width = (i: string) => (i.startsWith('·') ? LANE : CARD_W);
  const x = new Map<string, number>();
  // 4) 순서: 이웃의 평균 위치 순으로 여러 번 다듬는다
  const filled = layers.filter(Boolean);
  for (const layer of filled) layer.forEach((id, n) => x.set(id, (n - (layer.length - 1) / 2) * (CARD_W + GAP)));
  const mean = (id: string) => {
    const ns = near.get(id)!;
    return ns.length ? ns.reduce((s, n) => s + x.get(n)!, 0) / ns.length : x.get(id)!;
  };
  /** 순서를 지키며 겹치지 않게 놓는다(원하는 위치에서 가장 덜 벗어나게) */
  const settle = (layer: string[], want: number[]) => {
    const left: number[] = [];
    const right: number[] = [];
    layer.forEach((id, i) => {
      left[i] = i ? Math.max(want[i], left[i - 1] + (width(layer[i - 1]) + width(id)) / 2 + GAP / 2) : want[i];
    });
    for (let i = layer.length - 1; i >= 0; i--) {
      right[i] = i === layer.length - 1 ? want[i] : Math.min(want[i], right[i + 1] - (width(layer[i + 1]) + width(layer[i])) / 2 - GAP / 2);
    }
    layer.forEach((id, i) => x.set(id, (left[i] + right[i]) / 2));
  };
  for (let pass = 0; pass < 8; pass++) {
    const order = pass % 2 ? [...filled].reverse() : filled;
    for (const layer of order) {
      layer.sort((a, b) => mean(a) - mean(b));
      settle(layer, layer.map(mean));
    }
  }

  // 5) 좌표: 카드가 너무 많은 층은 여러 줄로 나눈다
  const out: Layout = new Map();
  let row = 0;
  for (const layer of filled) {
    const cards = layer.filter((i) => !i.startsWith('·'));
    if (!cards.length) {
      row++;
      continue;
    }
    if (cards.length <= PER_ROW) {
      for (const id of cards) out.set(id, { x: x.get(id)!, y: row * ROW_H });
      row++;
    } else {
      for (let k = 0; k < cards.length; k += PER_ROW) {
        const part = cards.slice(k, k + PER_ROW);
        part.forEach((id, n) => out.set(id, { x: (n - (part.length - 1) / 2) * (CARD_W + GAP), y: row * ROW_H }));
        row++;
      }
    }
  }
  return out;
}

/** 고른 카드를 현재 탭에 놓는다: 자료 카드 + 정리된 카드들(관계대로 선으로 연결) */
export function placeOrganized(result: Organized, sourceName: string, sourceUrl: string | undefined, center: { x: number; y: number }) {
  const app = useApp.getState();
  const b = app.bundle;
  const tabId = app.activeTabId;
  if (!b || !tabId) return;
  const cats = b.project.categories;
  const byPrefix = (p: string) => cats.find((c) => c.prefix === p && c.prefix !== 'AI') ?? cats[0];
  const srcCat = cats.find((c) => c.prefix === 'SR') ?? cats.find((c) => c.prefix === 'MM') ?? cats[0];
  const picked = uniqueIds(result.cards).filter((c) => c.pick);
  const newIds = new Set(picked.map((c) => c.id));
  const existing = new Map(Object.values(b.cards).map((c) => [c.index, c.id]));
  const onTab = new Set(b.canvases[tabId].placements.map((p) => p.cardId));

  // 고르지 않은 카드가 걸린 연결은 버린다
  const inner = result.links.filter((l) => newIds.has(l.from) && newIds.has(l.to));
  const outer = result.links.filter((l) => (newIds.has(l.from) && existing.has(l.to)) || (newIds.has(l.to) && existing.has(l.from)));
  // 같은 두 카드 사이의 중복·반대 방향 연결 제거
  const seen = new Set<string>();
  const links = inner.filter((l) => {
    const k = [l.from, l.to].sort().join('|');
    return seen.has(k) ? false : !!seen.add(k);
  });

  const SRC = '자료';
  const pos = layoutGraph(
    SRC,
    picked.map((c) => c.id),
    links.map((l) => [l.from, l.to]),
  );
  const top = center.y - ROW_H;
  const at = (id: string) => ({ x: center.x + pos.get(id)!.x - CARD_W / 2, y: top + pos.get(id)!.y });
  const srcId = app.createCard({
    categoryId: srcCat.id,
    ...at(SRC),
    patch: { title: result.title || sourceName, body: result.summary, source: sourceUrl ?? sourceName },
  });
  const made = new Map<string, string>();
  for (const c of picked) {
    const cat = byPrefix(c.prefix);
    const fields = { ...Object.fromEntries(cat.fields.map((f) => [f, ''])), ...c.fields };
    // 이 탭에 없는 기존 카드와의 관계는 선 대신 본문 링크로 남긴다(선은 보이지 않으므로)
    const refs = outer
      .map((l) => (l.from === c.id ? l.to : l.to === c.id ? l.from : null))
      .filter((x): x is string => !!x && !onTab.has(existing.get(x)!));
    const body = refs.length ? `${c.body}\n${refs.map((x) => `[[${x}]]`).join(' ')}`.trim() : c.body;
    made.set(c.id, app.createCard({ categoryId: cat.id, ...at(c.id), patch: { title: c.title, body, fields, source: sourceUrl ?? sourceName } }));
  }
  for (const l of links) app.addEdge(tabId, made.get(l.from)!, made.get(l.to)!, 'link', l.why);
  for (const l of outer) {
    const a = made.get(l.from) ?? existing.get(l.from)!;
    const z = made.get(l.to) ?? existing.get(l.to)!;
    if ((onTab.has(a) || made.has(l.from)) && (onTab.has(z) || made.has(l.to))) app.addEdge(tabId, a, z, 'link', l.why);
  }
  // 자료 카드는 흐름의 시작점(들어오는 연결이 없는 카드)에만 잇는다 — 전부에 이으면 선이 부챗살처럼 엉킨다
  const hasParent = new Set(links.map((l) => l.to));
  for (const c of picked) if (!hasParent.has(c.id)) app.addEdge(tabId, srcId, made.get(c.id)!, 'link');
  routeAroundCards(tabId, new Set([srcId, ...made.values()]));
  app.setEditing(null);
  app.select(srcId);
}

/** 카드 높이 어림값(아직 화면에 그려지기 전이므로 글 분량으로 계산) */
function estimateHeight(c: Card): number {
  const lines = (s: string, per: number) => s.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / per)), 0);
  const fields = Object.values(c.fields).filter((v) => v.trim()).reduce((n, v) => n + lines(v, 14), 0);
  return 44 + (c.title ? lines(c.title, 15) * 21 : 0) + fields * 19 + (c.body ? Math.min(10, lines(c.body, 19)) * 20 + 6 : 0);
}

/** 새로 만든 선 중 다른 카드를 가로지르는 것은 옆으로 휘어 놓는다 */
function routeAroundCards(tabId: string, added: Set<string>) {
  const app = useApp.getState();
  const b = app.bundle!;
  const cv = b.canvases[tabId];
  const rects = new Map<string, Rect>(cv.placements.filter((p) => b.cards[p.cardId]).map((p) => [p.cardId, { x: p.x, y: p.y, w: p.w ?? CARD_W, h: p.h ?? estimateHeight(b.cards[p.cardId]) }]));
  for (const e of cv.edges) {
    if (!added.has(e.source) && !added.has(e.target)) continue;
    const a = rects.get(e.source);
    const z = rects.get(e.target);
    if (!a || !z) continue;
    // 위→아래 연결은 앞 카드의 아랫변에서 뒤 카드의 윗변으로(층 사이 빈 곳을 지나가게)
    const down = z.y > a.y + a.h;
    const up = a.y > z.y + z.h;
    let [s, t] = nearestPair(a, z);
    if (down || up) {
      const sSide = down ? 'bottom' : 'top';
      const tSide = down ? 'top' : 'bottom';
      const dx = z.x - a.x;
      const sT = Math.abs(dx) < 40 ? 0.5 : dx > 0 ? 0.65 : 0.35;
      s = anchorAt(a, sSide, sT);
      t = anchorAt(z, tSide, 0.5);
      app.setEdgeGeometry(tabId, e.id, { ends: { s: { side: sSide, t: sT }, t: { side: tSide, t: 0.5 } } });
    }
    const others = [...rects].filter(([id]) => id !== e.source && id !== e.target).map(([, r]) => r);
    const hits = (bx: number, by: number) => {
      const pts = samplePath(curvePath(s, t, { x: bx, y: by }).d, 60);
      return others.filter((r) => pts.some((p) => p.x > r.x - 6 && p.x < r.x + r.w + 6 && p.y > r.y - 6 && p.y < r.y + r.h + 6)).length;
    };
    let best = { bx: 0, by: 0, n: hits(0, 0) };
    // 가까운 휨부터 시험: 좌우로, 필요하면 위아래로도
    for (let k = 0; best.n > 0 && k <= 10; k++) {
      for (const bx of k ? [k * 80, -k * 80] : [0]) {
        for (const by of [0, -45, 45, -90, 90]) {
          const n = hits(bx, by);
          if (n < best.n) best = { bx, by, n };
        }
      }
    }
    if (best.bx || best.by) app.setEdgeGeometry(tabId, e.id, { bend: { x: best.bx, y: best.by } });
  }
}

