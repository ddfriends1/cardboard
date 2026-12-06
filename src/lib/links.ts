// Obsidian식 [[링크]] 처리. 색인(CH-012)이나 제목으로 다른 카드를 가리킨다.
import type { Card, ProjectBundle } from '../types';

const WIKI = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;

export function wikiTargets(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(WIKI)) out.push(m[1].trim());
  return out;
}

/** 색인·옛 색인·제목 순으로 카드를 찾는다 */
export function resolveRef(ref: string, cards: Record<string, Card>): Card | undefined {
  const key = ref.trim().toLowerCase();
  const list = Object.values(cards);
  return (
    list.find((c) => c.index.toLowerCase() === key) ??
    list.find((c) => c.aliases.some((a) => a.toLowerCase() === key)) ??
    list.find((c) => c.title.trim().toLowerCase() === key)
  );
}

/** 카드 본문의 [[링크]]가 가리키는 카드 id들 */
export function outgoingLinks(card: Card, cards: Record<string, Card>): string[] {
  const ids = new Set<string>();
  for (const ref of wikiTargets(card.body)) {
    const t = resolveRef(ref, cards);
    if (t && t.id !== card.id) ids.add(t.id);
  }
  return [...ids];
}

/** 이 카드와 이어진 모든 카드: 본문 링크 + 어느 탭에서든 선으로 이어진 것, 양방향 */
export function connections(cardId: string, bundle: ProjectBundle): { out: string[]; back: string[] } {
  const out = new Set<string>();
  const back = new Set<string>();
  const card = bundle.cards[cardId];
  if (card) outgoingLinks(card, bundle.cards).forEach((id) => out.add(id));
  for (const other of Object.values(bundle.cards)) {
    if (other.id !== cardId && outgoingLinks(other, bundle.cards).includes(cardId)) back.add(other.id);
  }
  for (const canvas of Object.values(bundle.canvases)) {
    for (const e of canvas.edges) {
      if (e.source === cardId) out.add(e.target);
      if (e.target === cardId) back.add(e.source);
    }
  }
  return { out: [...out], back: [...back] };
}
