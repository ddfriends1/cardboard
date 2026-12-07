// "연결 찾기" 창 열기 신호 (화면 부품과 분리)
const EVENT = 'cardboard:find-links';

export function openLinkFinder(ids: string[]) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: ids }));
}

export function onOpenLinkFinder(fn: (ids: string[]) => void): () => void {
  const on = (e: Event) => fn((e as CustomEvent<string[]>).detail ?? []);
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
}
