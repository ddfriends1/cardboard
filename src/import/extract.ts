// 자료에서 글 뽑기 (추가 라이브러리 없이).
// - Word(.docx)·한글(.hwpx): zip 안의 XML에서 글자만 꺼낸다.
// - 한글(.hwp, 5.0): 복합 문서(CFB) 안의 본문 스트림을 풀어 문단 글자를 꺼낸다.
// - Claude 대화 내보내기(conversations.json): 대화별로 사람/Claude 말을 이어 붙인다.
// - PDF는 글을 뽑지 않고 Claude에게 파일 그대로 보낸다(표·그림까지 읽음).

// ---------- zip ----------
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  // 끝에서 "중앙 디렉터리 끝" 표시(0x06054b50)를 찾는다
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('압축 파일 형식이 아닙니다.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    const lnameLen = dv.getUint16(local + 26, true);
    const lextraLen = dv.getUint16(local + 28, true);
    const start = local + 30 + lnameLen + lextraLen;
    const raw = u8.subarray(start, start + csize);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, await inflateRaw(raw));
  }
  return out;
}

const xmlDecode = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&');

/** XML 문단 태그(<w:p>, <hp:p>) 단위로 글자 태그(<w:t>, <hp:t>) 내용을 모은다 */
function paragraphs(xml: string, para: string, text: string): string[] {
  const out: string[] = [];
  const paraRe = new RegExp(`<${para}[\\s>][\\s\\S]*?</${para}>`, 'g');
  const textRe = new RegExp(`<${text}(?:\\s[^>]*)?>([\\s\\S]*?)</${text}>|<(?:w:tab|hp:tab)\\b[^>]*/?>|<(?:w:br|hp:lineBreak)\\b[^>]*/?>`, 'g');
  for (const m of xml.matchAll(paraRe)) {
    let line = '';
    for (const t of m[0].matchAll(textRe)) {
      if (t[1] !== undefined) line += xmlDecode(t[1].replace(/<[^>]+>/g, ''));
      else if (/tab/.test(t[0])) line += '\t';
      else line += '\n';
    }
    out.push(line);
  }
  return out;
}

export async function docxText(buf: ArrayBuffer): Promise<string> {
  const files = await unzip(buf);
  const doc = files.get('word/document.xml');
  if (!doc) throw new Error('Word 문서(.docx)에서 본문을 찾지 못했습니다.');
  return paragraphs(new TextDecoder().decode(doc), 'w:p', 'w:t').join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function hwpxText(buf: ArrayBuffer): Promise<string> {
  const files = await unzip(buf);
  const sections = [...files.keys()].filter((k) => /^Contents\/section\d+\.xml$/i.test(k)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  if (!sections.length) throw new Error('한글 문서(.hwpx)에서 본문을 찾지 못했습니다.');
  const dec = new TextDecoder();
  return sections
    .map((s) => paragraphs(dec.decode(files.get(s)!), 'hp:p', 'hp:t').join('\n'))
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ---------- 한글 .hwp (복합 문서 CFB) ----------
function readCfb(buf: ArrayBuffer): Map<string, Uint8Array> {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  if (dv.getUint32(0, true) !== 0xe011cfd0) throw new Error('한글(.hwp) 파일 형식이 아닙니다. 한글 97 이전 문서는 .hwpx로 다시 저장해 주세요.');
  const secSize = 1 << dv.getUint16(30, true);
  const miniSize = 1 << dv.getUint16(32, true);
  const numFat = dv.getUint32(44, true);
  const dirStart = dv.getUint32(48, true);
  const miniCutoff = dv.getUint32(56, true);
  const miniFatStart = dv.getUint32(60, true);
  const difatStart = dv.getUint32(68, true);
  const sec = (n: number) => 512 + n * secSize;
  // FAT 섹터 목록(DIFAT)
  const fatSecs: number[] = [];
  for (let i = 0; i < 109 && fatSecs.length < numFat; i++) fatSecs.push(dv.getUint32(76 + i * 4, true));
  let d = difatStart;
  while (fatSecs.length < numFat && d < 0xfffffffa) {
    const per = secSize / 4 - 1;
    for (let i = 0; i < per && fatSecs.length < numFat; i++) fatSecs.push(dv.getUint32(sec(d) + i * 4, true));
    d = dv.getUint32(sec(d) + per * 4, true);
  }
  const fat: number[] = [];
  for (const s of fatSecs) for (let i = 0; i < secSize / 4; i++) fat.push(dv.getUint32(sec(s) + i * 4, true));
  const chain = (start: number) => {
    const out: number[] = [];
    for (let s = start, guard = 0; s < 0xfffffffa && guard < 1e6; s = fat[s], guard++) out.push(s);
    return out;
  };
  const readChain = (start: number, size: number) => {
    const parts = chain(start);
    const out = new Uint8Array(parts.length * secSize);
    parts.forEach((s, i) => out.set(u8.subarray(sec(s), sec(s) + secSize), i * secSize));
    return out.subarray(0, size);
  };
  // 디렉터리
  const dirBytes = readChain(dirStart, chain(dirStart).length * secSize);
  const ddv = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
  type Entry = { name: string; type: number; left: number; right: number; child: number; start: number; size: number };
  const entries: Entry[] = [];
  for (let o = 0; o + 128 <= dirBytes.length; o += 128) {
    const nameLen = ddv.getUint16(o + 64, true);
    let name = '';
    for (let i = 0; i < nameLen / 2 - 1; i++) name += String.fromCharCode(ddv.getUint16(o + i * 2, true));
    entries.push({
      name,
      type: ddv.getUint8(o + 66),
      left: ddv.getUint32(o + 68, true),
      right: ddv.getUint32(o + 72, true),
      child: ddv.getUint32(o + 76, true),
      start: ddv.getUint32(o + 116, true),
      size: ddv.getUint32(o + 120, true),
    });
  }
  const root = entries[0];
  const miniStream = readChain(root.start, root.size);
  const miniFat: number[] = [];
  if (miniFatStart < 0xfffffffa) {
    const mf = readChain(miniFatStart, chain(miniFatStart).length * secSize);
    const mdv = new DataView(mf.buffer, mf.byteOffset, mf.byteLength);
    for (let i = 0; i < mf.length / 4; i++) miniFat.push(mdv.getUint32(i * 4, true));
  }
  const readMini = (start: number, size: number) => {
    const out = new Uint8Array(Math.ceil(size / miniSize) * miniSize);
    let i = 0;
    for (let s = start, guard = 0; s < 0xfffffffa && guard < 1e6; s = miniFat[s], guard++, i++) out.set(miniStream.subarray(s * miniSize, (s + 1) * miniSize), i * miniSize);
    return out.subarray(0, size);
  };
  // 트리를 따라가며 "저장소/스트림" 경로로 모은다
  const files = new Map<string, Uint8Array>();
  const walk = (idx: number, prefix: string) => {
    if (idx >= entries.length || idx === 0xffffffff) return;
    const e = entries[idx];
    walk(e.left, prefix);
    walk(e.right, prefix);
    const path = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.type === 2) files.set(path, e.size < miniCutoff ? readMini(e.start, e.size) : readChain(e.start, e.size));
    else if (e.type === 1) walk(e.child, path);
  };
  walk(root.child, '');
  return files;
}

export async function hwpText(buf: ArrayBuffer): Promise<string> {
  const files = readCfb(buf);
  const header = files.get('FileHeader');
  if (!header) throw new Error('한글(.hwp) 파일 정보를 읽지 못했습니다.');
  const hdv = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const props = hdv.getUint32(36, true);
  if (props & 2) throw new Error('암호가 걸린 한글 문서는 읽을 수 없습니다.');
  const compressed = (props & 1) === 1;
  const sections = [...files.keys()].filter((k) => /^BodyText\/Section\d+$/.test(k)).sort((a, b) => Number(a.match(/\d+$/)![0]) - Number(b.match(/\d+$/)![0]));
  if (!sections.length) throw new Error('한글(.hwp) 본문을 찾지 못했습니다(배포용 문서일 수 있음).');
  const out: string[] = [];
  for (const s of sections) {
    let data = files.get(s)!;
    if (compressed) data = await inflateRaw(data);
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let p = 0;
    while (p + 4 <= data.length) {
      const h = dv.getUint32(p, true);
      const tag = h & 0x3ff;
      let size = h >>> 20;
      p += 4;
      if (size === 0xfff) {
        size = dv.getUint32(p, true);
        p += 4;
      }
      if (tag === 67) {
        // 문단 글자(UTF-16). 32 미만은 조절 문자: 일부는 8칸(16바이트)을 차지한다
        let line = '';
        for (let i = 0; i + 1 < size; ) {
          const ch = dv.getUint16(p + i, true);
          if (ch >= 32) {
            line += String.fromCharCode(ch);
            i += 2;
          } else if (ch === 9) {
            line += '\t';
            i += 16;
          } else if (ch === 10 || ch === 13) {
            line += ch === 10 ? '\n' : '';
            i += 2;
          } else if ([0, 24, 25, 26, 27, 28, 29, 30, 31].includes(ch)) {
            if (ch === 30 || ch === 31) line += ' ';
            i += 2;
          } else i += 16;
        }
        out.push(line);
      }
      p += size;
    }
    out.push('');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- Claude 대화 내보내기 ----------
export interface ClaudeConversation {
  id: string;
  name: string;
  updatedAt: string;
  text: string;
  messages: number;
}

/** claude.ai 설정 → 데이터 내보내기에서 받은 conversations.json */
export function parseClaudeExport(json: unknown): ClaudeConversation[] | null {
  if (!Array.isArray(json) || !json.length || !json[0] || typeof json[0] !== 'object' || !('chat_messages' in json[0])) return null;
  return (json as Record<string, unknown>[])
    .map((c) => {
      const msgs = (c.chat_messages as Record<string, unknown>[]) ?? [];
      const text = msgs
        .map((m) => {
          const parts = Array.isArray(m.content)
            ? (m.content as { type?: string; text?: string }[]).filter((x) => x.type === 'text' && x.text).map((x) => x.text).join('\n')
            : '';
          const body = (parts || (m.text as string) || '').trim();
          return body ? `${m.sender === 'human' ? '사용자' : 'Claude'}: ${body}` : '';
        })
        .filter(Boolean)
        .join('\n\n');
      return { id: String(c.uuid ?? Math.random()), name: String(c.name || '제목 없는 대화'), updatedAt: String(c.updated_at ?? ''), text, messages: msgs.length };
    })
    .filter((c) => c.text)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

// ---------- 공통 ----------
export function readAsText(buf: ArrayBuffer): string {
  const u8 = new Uint8Array(buf);
  // UTF-8이 아니면 한국어 옛 인코딩(EUC-KR)으로 다시 시도
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(u8);
  if (!utf8.includes('�')) return utf8;
  try {
    return new TextDecoder('euc-kr').decode(u8);
  } catch {
    return utf8;
  }
}

export function toBase64(buf: ArrayBuffer): string {
  const u8 = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

/** HTML에서 본문 글자만 대충 뽑기(웹 글 링크용) */
export function htmlToText(html: string): { title: string; text: string } {
  const title = xmlDecode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '');
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return { title, text: xmlDecode(body).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim() };
}
