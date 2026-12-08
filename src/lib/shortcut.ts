// 바로가기(링크·파일·폴더): 만들 때 쓰는 이름 짓기와 열기
import { isApp, invoke } from '../platform';
import { useApp, CARD_W } from '../store';
import type { Shortcut } from '../types';

/** 'naver.com' 처럼 앞부분 없이 쓴 주소도 받아 준다. 주소가 아니면 null */
export function toUrl(s: string): string | null {
  const v = s.trim();
  if (!v || /\s/.test(v)) return null;
  if (/^(https?:\/\/|mailto:)\S+/i.test(v)) return v;
  return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(v) ? `https://${v}` : null;
}

export function shortcutName(s: Shortcut): string {
  if (s.kind === 'file') return s.target.replace(/\/$/, '').split('/').pop() || s.target;
  return s.target.replace(/^(https?:\/\/(www\.)?|mailto:)/i, '').replace(/\/$/, '');
}

export async function openShortcut(s: Shortcut) {
  const toast = useApp.getState().showToast;
  try {
    if (isApp()) {
      const onlyShown = await invoke<boolean>('open_shortcut', { kind: s.kind, target: s.target });
      if (onlyShown) toast('실행 파일은 열지 않고 Finder에서 보여 줍니다');
    } else if (s.kind === 'url') {
      const url = toUrl(s.target);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      else toast('열 수 없는 주소입니다');
    } else toast('파일 바로가기는 맥 앱에서만 열 수 있습니다');
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e));
  }
}

/** 현재 탭의 (x, y)에 바로가기 카드를 만든다 */
export function createShortcutCard(s: Shortcut, x: number, y: number, title = ''): string {
  const app = useApp.getState();
  const cats = app.bundle!.project.categories;
  const memo = cats.find((c) => c.prefix === 'MM') ?? cats[0];
  const name = shortcutName(s);
  // 이미 카드가 있는 자리면 아래로 비켜 놓는다
  const taken = app.bundle!.canvases[app.activeTabId!].placements;
  let px = x - CARD_W / 2;
  let py = y - 24;
  while (taken.some((p) => Math.abs(p.x - px) < CARD_W - 20 && Math.abs(p.y - py) < 120)) py += 130;
  const id = app.createCard({
    categoryId: memo.id,
    x: px,
    y: py,
    patch: { title: title.trim() || (name.length > 40 ? `${name.slice(0, 39)}…` : name), shortcut: s },
  });
  app.setEditing(null);
  app.select(id);
  return id;
}
