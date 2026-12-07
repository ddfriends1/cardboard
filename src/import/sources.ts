// 파일·링크를 Claude에게 보낼 자료(Source)로 바꾼다.
import { isApp, invoke } from '../platform';
import { docxText, hwpText, hwpxText, htmlToText, parseClaudeExport, readAsText, toBase64, type ClaudeConversation } from './extract';
import type { Source } from './organize';

export type FileResult = { source: Source } | { conversations: ClaudeConversation[]; name: string };

export const ACCEPT = '.pdf,.docx,.hwp,.hwpx,.txt,.md,.markdown,.json,.csv';

export async function fileToSource(file: File): Promise<FileResult> {
  const name = file.name;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const buf = await file.arrayBuffer();
  if (ext === 'pdf') {
    if (buf.byteLength > 30 * 1024 * 1024) throw new Error('PDF가 너무 큽니다(30MB까지)');
    return { source: { kind: 'pdf', name, base64: toBase64(buf) } };
  }
  if (ext === 'docx') return { source: { kind: 'text', name, text: await docxText(buf) } };
  if (ext === 'hwpx') return { source: { kind: 'text', name, text: await hwpxText(buf) } };
  if (ext === 'hwp') return { source: { kind: 'text', name, text: await hwpText(buf) } };
  if (ext === 'doc') throw new Error('예전 Word 형식(.doc)은 읽을 수 없습니다. .docx로 저장해 주세요');
  const text = readAsText(buf);
  if (ext === 'json') {
    try {
      const conv = parseClaudeExport(JSON.parse(text));
      if (conv) return { conversations: conv, name };
    } catch {
      // 일반 JSON으로 취급
    }
  }
  if (!text.trim()) throw new Error('파일에서 글을 찾지 못했습니다');
  return { source: { kind: 'text', name, text } };
}

const ytId = (url: string) => url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/)?.[1];

/** 링크 → 자료. 맥 앱은 직접 받아 오고(유튜브 자막 포함), 웹은 Claude가 서버에서 읽는다 */
export async function linkToSource(raw: string): Promise<Source> {
  const url = raw.trim();
  if (!/^https?:\/\//.test(url)) throw new Error('http(s)로 시작하는 주소를 넣어 주세요');
  if (/claude\.ai\/(share|chat)\//.test(url))
    throw new Error('Claude 대화 링크는 직접 읽을 수 없습니다. 대화 내용을 복사해 "붙여넣기"에 넣거나, claude.ai 설정 → 데이터 내보내기 파일(conversations.json)을 불러오세요');
  const id = ytId(url);
  if (!isApp()) {
    if (id) return { kind: 'link', name: '유튜브 영상', url, note: '웹에서는 영상의 제목·설명 위주로 정리됩니다. 내용까지 정리하려면 유튜브 "스크립트 표시"로 자막을 복사해 붙여넣기에 넣으세요.' };
    return { kind: 'link', name: url, url };
  }
  const html = await invoke<string>('fetch_url', { url });
  if (id) return youtube(html, url);
  const { title, text } = htmlToText(html);
  if (text.length < 200) return { kind: 'link', name: title || url, url };
  return { kind: 'text', name: title || url, text, url };
}

async function youtube(html: string, url: string): Promise<Source> {
  const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{[\s\S]+?\})\s*;\s*(?:var\s|<\/script)/);
  if (!m) throw new Error('영상 정보를 읽지 못했습니다. 잠시 후 다시 시도하세요');
  const pr = JSON.parse(m[1]);
  const title: string = pr?.videoDetails?.title ?? '유튜브 영상';
  const desc: string = pr?.videoDetails?.shortDescription ?? '';
  const author: string = pr?.videoDetails?.author ?? '';
  const tracks: { baseUrl: string; languageCode: string; kind?: string }[] = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const pick = tracks.find((t) => t.languageCode === 'ko' && t.kind !== 'asr') ?? tracks.find((t) => t.languageCode === 'ko') ?? tracks.find((t) => t.languageCode === 'en') ?? tracks[0];
  let transcript = '';
  if (pick) {
    try {
      const j = JSON.parse(await invoke<string>('fetch_url', { url: `${pick.baseUrl}&fmt=json3` }));
      transcript = (j.events ?? [])
        .map((e: { segs?: { utf8: string }[] }) => (e.segs ?? []).map((s) => s.utf8).join(''))
        .join('')
        .replace(/\n+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    } catch {
      transcript = '';
    }
  }
  const text = [`제목: ${title}`, author && `채널: ${author}`, desc && `설명:\n${desc}`, transcript ? `자막:\n${transcript}` : '(자막 없음 — 제목과 설명만 있음)'].filter(Boolean).join('\n\n');
  return {
    kind: 'text',
    name: title,
    text,
    url,
    note: transcript ? undefined : '이 영상의 자막을 가져오지 못해 제목·설명만 정리했습니다. 유튜브에서 "스크립트 표시"로 자막을 복사해 붙여넣기에 넣으면 내용까지 정리됩니다.',
  };
}
