// 두 기기에서 고친 같은 프로젝트를 합친다.
// - 카드: 카드마다 더 나중에 고친 쪽을 쓴다. 한쪽에서 지운 카드(지운 기록이 더 나중)는 지운다.
// - 탭·카테고리·배치: 더 나중에 고친 프로젝트를 바탕으로, 다른 쪽에만 있는 것을 더한다.
// - 색인 번호: 두 기기가 같은 번호(예: CH-005)를 따로 붙였으면 한쪽에 새 번호를 준다.
import type { Card, ProjectBundle } from '../types';

const later = (a?: string, b?: string) => ((a ?? '') >= (b ?? '') ? a : b);

export function mergeBundles(local: ProjectBundle, remote: ProjectBundle): ProjectBundle {
  const localNewer = local.project.updatedAt >= remote.project.updatedAt;
  const newer = structuredClone(localNewer ? local : remote);
  const older = localNewer ? remote : local;

  // 지운 기록 합치기
  const deleted: Record<string, string> = { ...(older.deleted ?? {}) };
  for (const [id, at] of Object.entries(newer.deleted ?? {})) deleted[id] = later(deleted[id], at)!;

  // 카드: 더 나중에 고친 쪽
  const cards: Record<string, Card> = {};
  for (const id of new Set([...Object.keys(local.cards), ...Object.keys(remote.cards)])) {
    const a = local.cards[id];
    const b = remote.cards[id];
    const pick = !a ? b : !b ? a : a.updatedAt >= b.updatedAt ? a : b;
    if (deleted[id] && deleted[id] >= pick.updatedAt) continue;
    cards[id] = structuredClone(pick);
  }

  // 프로젝트 정보
  const project = newer.project;
  for (const [k, n] of Object.entries(older.project.counters)) project.counters[k] = Math.max(project.counters[k] ?? 0, n);
  for (const c of older.project.categories) if (!project.categories.some((x) => x.id === c.id)) project.categories.push(structuredClone(c));
  for (const t of older.project.tabs) if (!project.tabs.some((x) => x.id === t.id)) project.tabs.push(structuredClone(t));

  // 배치·선: 더 새 쪽 탭 화면에, 다른 쪽에만 있는 카드 배치와 선을 더한다
  const canvases: ProjectBundle['canvases'] = {};
  for (const t of project.tabs) {
    const base = structuredClone(newer.canvases[t.id] ?? older.canvases[t.id] ?? { placements: [], edges: [] });
    const other = older.canvases[t.id];
    if (other && newer.canvases[t.id]) {
      for (const p of other.placements) if (!base.placements.some((x) => x.cardId === p.cardId)) base.placements.push(structuredClone(p));
      for (const e of other.edges) if (!base.edges.some((x) => x.id === e.id)) base.edges.push(structuredClone(e));
      for (const g of other.groups ?? []) if (!(base.groups ?? []).some((x) => x.id === g.id)) (base.groups ??= []).push(structuredClone(g));
    }
    base.placements = base.placements.filter((p) => cards[p.cardId]);
    base.edges = base.edges.filter((e) => cards[e.source] && cards[e.target]);
    canvases[t.id] = base;
  }

  // 색인 겹침 정리: 먼저 만든 카드가 번호를 지킨다
  const byIndex = new Map<string, Card>();
  for (const c of Object.values(cards).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (!byIndex.has(c.index)) {
      byIndex.set(c.index, c);
      continue;
    }
    const prefix = c.index.split('-')[0];
    let n = project.counters[prefix] ?? 0;
    let idx: string;
    do idx = `${prefix}-${String(++n).padStart(3, '0')}`;
    while (byIndex.has(idx));
    project.counters[prefix] = n;
    c.aliases = [...new Set([...c.aliases, c.index])];
    c.index = idx;
    byIndex.set(idx, c);
  }

  project.updatedAt = later(local.project.updatedAt, remote.project.updatedAt)!;
  return { project, cards, canvases, ...(Object.keys(deleted).length ? { deleted } : {}) };
}

/** 내용이 같은지(저장·업로드를 건너뛰려고) */
export function sameBundle(a: ProjectBundle, b: ProjectBundle): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
