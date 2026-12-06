// 카드 색과 글자색 계산. 배경 밝기를 보고 검정/흰 글자 중 더 잘 보이는 쪽을 고른다.

export const PASTELS = [
  '#F6E3A6', // 버터
  '#F5D3CF', // 블러시
  '#F3D6BF', // 피치
  '#DCEBC9', // 세이지
  '#CDE8E1', // 민트
  '#D2E2F5', // 스카이
  '#DDD7F4', // 라벤더
  '#EED6EA', // 오키드
  '#EEE6D5', // 샌드
  '#E5E5E1', // 스톤
  '#E6EFCF', // 피스타치오
  '#FFFFFF', // 화이트
];

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return 1;
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const DARK_TEXT = '#1f1b16';
const LIGHT_TEXT = '#ffffff';

export function textColorFor(bg: string): string {
  return contrast(bg, DARK_TEXT) >= contrast(bg, LIGHT_TEXT) ? DARK_TEXT : LIGHT_TEXT;
}

/** 어느 글자색을 써도 4.5:1 대비가 안 나오면 경고 */
export function isHardToRead(bg: string): boolean {
  return Math.max(contrast(bg, DARK_TEXT), contrast(bg, LIGHT_TEXT)) < 4.5;
}

/** 너무 진한(파스텔이 아닌) 색인지 — 색 고르기에서 안내용 */
export function isTooDark(bg: string): boolean {
  return luminance(bg) < 0.35;
}
