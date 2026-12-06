// 프로젝트 ↔ 파일 묶음 변환. 맥 앱의 폴더 저장, 폴더 내보내기/불러오기가 모두 같은 모양을 쓴다(Obsidian 호환).
//   .cardboard/project.json        프로젝트 정보(종류·카테고리·탭·색인 번호)
//   .cardboard/canvas/<탭id>.json  탭별 카드 위치와 선
//   .cardboard/deleted.json        지운 카드 기록(기기 간 동기화용)
//   cards/<색인> <제목>.md          카드 한 장 = 마크다운 파일 하나
import type { ProjectBundle, Card } from '../types';
import { cardToFile, fileToCard, safeFileName } from '../lib/markdown';

export type FileMap = Record<string, string>;

export function cardFileName(card: Card): string {
  const name = safeFileName(card.title);
  return name ? `${card.index} ${name}.md` : `${card.index}.md`;
}

export function bundleToFiles(b: ProjectBundle): FileMap {
  const files: FileMap = { '.cardboard/project.json': JSON.stringify(b.project, null, 2) };
  for (const [tabId, canvas] of Object.entries(b.canvases)) files[`.cardboard/canvas/${tabId}.json`] = JSON.stringify(canvas, null, 2);
  if (b.deleted && Object.keys(b.deleted).length) files['.cardboard/deleted.json'] = JSON.stringify(b.deleted, null, 2);
  const catName = (id: string) => b.project.categories.find((c) => c.id === id)?.name ?? '';
  const used = new Set<string>();
  for (const card of Object.values(b.cards)) {
    let name = cardFileName(card);
    // 같은 이름이 겹치면(드묾) 뒤에 id 일부를 붙인다
    if (used.has(name.toLowerCase())) name = name.replace(/\.md$/, ` ${card.id.slice(-4)}.md`);
    used.add(name.toLowerCase());
    files[`cards/${name}`] = cardToFile(card, catName(card.categoryId));
  }
  return files;
}

export function filesToBundle(files: FileMap): ProjectBundle | null {
  const pj = files['.cardboard/project.json'];
  if (!pj) return null;
  const project = JSON.parse(pj);
  const canvases: ProjectBundle['canvases'] = {};
  const cards: ProjectBundle['cards'] = {};
  for (const [path, text] of Object.entries(files)) {
    const m = path.match(/^\.cardboard\/canvas\/(.+)\.json$/);
    if (m) canvases[m[1]] = JSON.parse(text);
    else if (path.startsWith('cards/') && path.endsWith('.md')) {
      const c = fileToCard(text);
      if (c) cards[c.id] = c;
    }
  }
  for (const t of project.tabs) canvases[t.id] ??= { placements: [], edges: [] };
  const deleted = files['.cardboard/deleted.json'] ? JSON.parse(files['.cardboard/deleted.json']) : undefined;
  return { project, cards, canvases, ...(deleted ? { deleted } : {}) };
}
