// 마크다운 ↔ 편집기 HTML 변환, 카드 ↔ .md 파일 변환.
// 편집기(Tiptap)는 HTML을 다루고, 저장은 Obsidian과 호환되는 마크다운으로 한다.
// 앱이 쓰는 서식(제목, 굵게, 기울임, 목록, 인용, 코드)만 지원하는 작은 변환기다.

import type { Card } from '../types';

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function inlineMd(s: string, rich = false): string {
  const html = escapeHtml(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>');
  // 링크는 보기 전용에서만(편집기는 링크 서식을 다루지 않으므로 글자 그대로 둔다)
  return rich ? html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>') : html;
}

/**
 * rich = 보기 전용(Claude의 긴 답변 등): 코드 블록·표·구분선·링크까지 그린다.
 * 편집기에 넣을 때는 rich를 끈다(편집기가 지원하지 않는 서식은 넣지 않는다).
 */
export function markdownToHtml(md: string, opts: { rich?: boolean } = {}): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  const rich = !!opts.rich;
  const inl = (x: string) => inlineMd(x, rich);
  const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  let list: 'ul' | 'ol' | null = null;
  let para: string[] = [];

  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inl).join('<br>')}</p>`);
    para = [];
  };
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };

  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (rich && /^\s*```/.test(line)) {
      // 코드 블록: 닫는 ``` 까지 그대로
      flushPara();
      closeList();
      const code: string[] = [];
      while (++li < lines.length && !/^\s*```/.test(lines[li])) code.push(lines[li]);
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }
    if (rich && /^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[li + 1] ?? '')) {
      // 표: 머리줄 + 구분줄 + 내용줄
      flushPara();
      closeList();
      const head = cells(line);
      li++;
      const rows: string[][] = [];
      while (li + 1 < lines.length && /^\s*\|.*\|\s*$/.test(lines[li + 1])) rows.push(cells(lines[++li]));
      out.push(`<table><thead><tr>${head.map((h) => `<th>${inl(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inl(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (rich && /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flushPara();
      closeList();
      out.push('<hr>');
      continue;
    }
    if (rich && (m = line.match(/^(#{4,6})\s+(.*)$/))) {
      flushPara();
      closeList();
      out.push(`<h3>${inl(m[2])}</h3>`);
      continue;
    }
    if (!line.trim()) {
      flushPara();
      closeList();
    } else if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      flushPara();
      closeList();
      out.push(`<h${m[1].length}>${inl(m[2])}</h${m[1].length}>`);
    } else if ((m = line.match(/^\s*[-*]\s+(.*)$/))) {
      flushPara();
      if (list !== 'ul') {
        closeList();
        out.push('<ul>');
        list = 'ul';
      }
      out.push(`<li><p>${inl(m[1])}</p></li>`);
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flushPara();
      if (list !== 'ol') {
        closeList();
        out.push('<ol>');
        list = 'ol';
      }
      out.push(`<li><p>${inl(m[1])}</p></li>`);
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      flushPara();
      closeList();
      out.push(`<blockquote><p>${inl(m[1])}</p></blockquote>`);
    } else {
      closeList();
      para.push(line);
    }
  }
  flushPara();
  closeList();
  return out.join('');
}

function inlineHtml(node: Node): string {
  let s = '';
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      s += child.textContent ?? '';
      return;
    }
    const el = child as HTMLElement;
    const inner = inlineHtml(el);
    switch (el.tagName) {
      case 'STRONG':
      case 'B':
        s += `**${inner}**`;
        break;
      case 'EM':
      case 'I':
        s += `*${inner}*`;
        break;
      case 'S':
        s += `~~${inner}~~`;
        break;
      case 'CODE':
        s += '`' + inner + '`';
        break;
      case 'BR':
        s += '\n';
        break;
      default:
        s += inner;
    }
  });
  return s;
}

export function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild!;
  const blocks: string[] = [];
  root.childNodes.forEach((n) => {
    const el = n as HTMLElement;
    switch (el.tagName) {
      case 'H1':
      case 'H2':
      case 'H3':
        blocks.push(`${'#'.repeat(Number(el.tagName[1]))} ${inlineHtml(el)}`);
        break;
      case 'UL':
        blocks.push(Array.from(el.children).map((li) => `- ${inlineHtml(li).trim()}`).join('\n'));
        break;
      case 'OL':
        blocks.push(Array.from(el.children).map((li, i) => `${i + 1}. ${inlineHtml(li).trim()}`).join('\n'));
        break;
      case 'BLOCKQUOTE':
        blocks.push(inlineHtml(el).trim().split('\n').map((l) => `> ${l}`).join('\n'));
        break;
      default:
        if (n.nodeType === Node.TEXT_NODE) blocks.push(n.textContent ?? '');
        else blocks.push(inlineHtml(el));
    }
  });
  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** 미리보기용: 마크다운 기호를 걷어낸 평문 */
export function plainText(md: string): string {
  return md
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/^\s*([-*]|\d+[.)])\s+/gm, '• ')
    .replace(/^>\s?/gm, '')
    .replace(/[*`~]/g, '');
}

// ---------- 카드 ↔ .md 파일 ----------
// 앞머리 값은 JSON으로 적는다. JSON은 올바른 YAML이기도 해서 Obsidian에서도 읽힌다.

const FRONT_KEYS: (keyof Card)[] = [
  'id', 'index', 'aliases', 'title', 'categoryId', 'color', 'fields', 'author', 'sendToClaude',
  'threadId', 'parentId', 'source', 'shortcut', 'suggestions', 'review', 'history', 'createdAt', 'updatedAt',
];

export function cardToFile(card: Card, categoryName: string): string {
  const front: string[] = ['---'];
  for (const key of FRONT_KEYS) {
    const v = card[key];
    if (v === undefined) continue;
    front.push(`${key}: ${JSON.stringify(v)}`);
  }
  front.push(`category: ${JSON.stringify(categoryName)}`);
  front.push('---', '');
  let body = card.body;
  if (card.fullAnswer) body += `\n\n<!-- cardboard:full-answer -->\n${card.fullAnswer}`;
  return front.join('\n') + body + '\n';
}

export function fileToCard(text: string): Card | null {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const obj: Record<string, unknown> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    const raw = line.slice(i + 1).trim();
    try {
      obj[key] = JSON.parse(raw);
    } catch {
      obj[key] = raw;
    }
  }
  let body = m[2].trimEnd();
  let fullAnswer: string | undefined;
  const marker = '<!-- cardboard:full-answer -->';
  const at = body.indexOf(marker);
  if (at >= 0) {
    fullAnswer = body.slice(at + marker.length).trim();
    body = body.slice(0, at).trim();
  }
  if (typeof obj.id !== 'string') return null;
  delete obj.category;
  return {
    aliases: [],
    fields: {},
    author: 'user',
    sendToClaude: false,
    title: '',
    index: '',
    categoryId: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...(obj as Partial<Card>),
    body,
    fullAnswer,
  } as Card;
}

export function safeFileName(s: string): string {
  return s.replace(/[\\/:*?"<>|#^[\]]/g, '').trim().slice(0, 60);
}
