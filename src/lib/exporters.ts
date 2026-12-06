// 원고로 내보내기: 탭 순서대로, 탭 안에서는 위→아래·왼→오른쪽 순서로 카드를 이어 붙인다.
// Claude 답변 카드는 원고에 넣지 않는다.
import type { Card, ProjectBundle } from '../types';
import { markdownToHtml, plainText, safeFileName } from './markdown';
import { categoryOf } from '../store';
import { saveTextFile, printHtml } from '../platform';

type Format = 'fountain' | 'doc' | 'pdf' | 'md';

function orderedSections(b: ProjectBundle): { tab: string; cards: Card[] }[] {
  const seen = new Set<string>();
  return b.project.tabs.map((t) => {
    const cards = [...b.canvases[t.id].placements]
      .sort((p, q) => (Math.abs(p.y - q.y) < 60 ? p.x - q.x : p.y - q.y))
      .map((p) => b.cards[p.cardId])
      .filter((c) => c && c.author === 'user' && !seen.has(c.id) && seen.add(c.id));
    return { tab: t.name, cards };
  });
}

const stripLinks = (s: string) => s.replace(/\[\[([^\]|]+)(\|([^\]]*))?\]\]/g, (_, a, __, label) => label ?? a);

function toFountain(b: ProjectBundle): string {
  const out: string[] = [`Title: ${b.project.name}`, ''];
  for (const s of orderedSections(b)) {
    out.push(`# ${s.tab}`, '');
    for (const c of s.cards) {
      const prefix = categoryOf(b, c).prefix;
      const body = stripLinks(plainText(c.body)).trim();
      if (prefix === 'SC' || prefix === 'SN') {
        const heading = (c.title || '장면').toUpperCase();
        out.push(/^(INT|EXT|내부|외부)/i.test(heading) ? heading : `.${heading}`, '');
        if (body) out.push(body, '');
      } else if (prefix === 'DL') {
        const who = (c.fields['화자'] || c.title || '인물').toUpperCase();
        out.push(`@${who}`, body, '');
      } else {
        if (c.title) out.push(`[[${c.title}]]`);
        if (body) out.push(body);
        out.push('');
      }
    }
  }
  return out.join('\n');
}

function toMarkdown(b: ProjectBundle): string {
  const out = [`# ${b.project.name}`, ''];
  for (const s of orderedSections(b)) {
    out.push(`## ${s.tab}`, '');
    for (const c of s.cards) {
      if (c.title) out.push(`### ${c.title}`, '');
      if (c.body) out.push(stripLinks(c.body), '');
    }
  }
  return out.join('\n');
}

function toHtml(b: ProjectBundle): string {
  const md = toMarkdown(b);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${b.project.name}</title>
<style>body{font-family:"AppleMyungjo","Nanum Myeongjo",serif;max-width:42em;margin:2em auto;line-height:1.7}h2{page-break-before:always}h2:first-of-type{page-break-before:avoid}</style>
</head><body>${markdownToHtml(md)}</body></html>`;
}

export async function exportManuscript(b: ProjectBundle, f: Format) {
  const base = safeFileName(b.project.name) || '원고';
  if (f === 'fountain') await saveTextFile(`${base}.fountain`, toFountain(b));
  else if (f === 'md') await saveTextFile(`${base}.md`, toMarkdown(b), 'text/markdown');
  else if (f === 'doc') await saveTextFile(`${base}.doc`, toHtml(b), 'application/msword');
  else await printHtml(base, toHtml(b));
}
