// 테마 = 바탕 무늬 + 화면 색 토큰 + 카드 장식 + 선 기본값.
// 바탕 무늬는 "타일 크기"를 갖고 있어서 캔버스를 확대/축소하면 같이 커지고 작아진다.
// 글자 대비: text·muted는 ui/panel 위에서 4.5:1 이상이 되도록 골랐다.

import type { EdgePath } from '../types';

export type CardDeco = 'none' | 'pin' | 'clip';
/** 선 끝이 붙는 위치: nearest = 두 카드에서 가장 가까운 점, top = 카드 위쪽 가운데(압정/집게) */
export type Anchor = 'nearest' | 'top';

export interface BgLayer {
  image: string;
  /** 확대 100%일 때 타일 한 변 길이(px) */
  size: number;
}

export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  bg: { base: string; layers: BgLayer[] };
  /** SVG로 그리는 정교한 무늬(확대해도 선명). 있으면 layers 대신 쓴다 */
  pattern?: 'cork' | 'pegboard' | 'chalk';
  ui: {
    app: string; // 가장 바깥 바탕(사이드바 등)
    panel: string; // 떠 있는 패널·메뉴
    text: string;
    muted: string;
    faint: string; // 아주 옅은 구분선/칸 바탕
    border: string;
    accent: string;
    accentText: string;
    hover: string;
    canvasText: string; // 캔버스 위에 바로 놓이는 글자(상자 이름 등)
  };
  card: { shadow: string; shadowHover: string; radius: number; deco: CardDeco; tilt: number };
  edge: { color: string; conversation: string; path: Exclude<EdgePath, 'auto'> | 'sag'; anchor: Anchor; sag: number };
}

export const THEMES: Theme[] = [
  {
    id: 'paper',
    name: '종이',
    dark: false,
    bg: { base: '#F5F2EB', layers: [{ image: 'radial-gradient(circle, rgba(70,60,45,0.16) 1px, transparent 1.3px)', size: 22 }] },
    ui: {
      app: '#FBFAF7', panel: '#FFFFFF', text: '#1E1C19', muted: '#6A655C', faint: '#F2EFE8', border: '#E6E2D9',
      accent: '#1E1C19', accentText: '#FFFFFF', hover: 'rgba(30,28,25,0.05)', canvasText: '#1E1C19',
    },
    card: { shadow: '0 1px 2px rgba(40,30,15,0.06), 0 3px 10px rgba(40,30,15,0.06)', shadowHover: '0 2px 4px rgba(40,30,15,0.08), 0 8px 24px rgba(40,30,15,0.10)', radius: 10, deco: 'none', tilt: 0 },
    edge: { color: '#8E877B', conversation: '#1E1C19', path: 'curve', anchor: 'nearest', sag: 0 },
  },
  {
    id: 'studio',
    name: '작업실',
    dark: true,
    bg: { base: '#16171A', layers: [{ image: 'radial-gradient(circle, rgba(255,255,255,0.07) 1px, transparent 1.3px)', size: 22 }] },
    ui: {
      app: '#1A1B1E', panel: '#222327', text: '#EDEDEF', muted: '#A1A2A9', faint: '#26272C', border: '#2E2F35',
      accent: '#EDEDEF', accentText: '#1A1B1E', hover: 'rgba(255,255,255,0.06)', canvasText: '#EDEDEF',
    },
    card: { shadow: '0 1px 2px rgba(0,0,0,0.4), 0 6px 18px rgba(0,0,0,0.35)', shadowHover: '0 2px 4px rgba(0,0,0,0.45), 0 12px 30px rgba(0,0,0,0.45)', radius: 10, deco: 'none', tilt: 0 },
    edge: { color: '#6E717A', conversation: '#D9D9DC', path: 'curve', anchor: 'nearest', sag: 0 },
  },
  {
    id: 'cork',
    name: '코르크',
    dark: false,
    bg: { base: '#C29A70', layers: [] },
    pattern: 'cork',
    ui: {
      app: '#FAF7F2', panel: '#FFFFFF', text: '#2B2119', muted: '#6E6255', faint: '#F2ECE3', border: '#E7DFD3',
      accent: '#2B2119', accentText: '#FFFFFF', hover: 'rgba(43,33,25,0.05)', canvasText: '#2B2119',
    },
    card: { shadow: '0 1px 1px rgba(50,30,10,0.18), 0 6px 14px -4px rgba(50,30,10,0.35)', shadowHover: '0 2px 2px rgba(50,30,10,0.2), 0 12px 24px -6px rgba(50,30,10,0.4)', radius: 2, deco: 'pin', tilt: 1.1 },
    edge: { color: '#A8322A', conversation: '#A8322A', path: 'sag', anchor: 'top', sag: 0.16 },
  },
  {
    id: 'pegboard',
    name: '타공판',
    dark: false,
    bg: { base: '#ECEAE5', layers: [] },
    pattern: 'pegboard',
    ui: {
      app: '#F7F7F6', panel: '#FFFFFF', text: '#1C1E21', muted: '#62666D', faint: '#EFEFED', border: '#E2E2DF',
      accent: '#1C1E21', accentText: '#FFFFFF', hover: 'rgba(28,30,33,0.05)', canvasText: '#1C1E21',
    },
    card: { shadow: '0 1px 1px rgba(20,22,26,0.10), 0 4px 12px -2px rgba(20,22,26,0.18)', shadowHover: '0 2px 2px rgba(20,22,26,0.12), 0 10px 22px -4px rgba(20,22,26,0.24)', radius: 3, deco: 'clip', tilt: 0.6 },
    edge: { color: '#3B3F45', conversation: '#3B3F45', path: 'sag', anchor: 'top', sag: 0.05 },
  },
  {
    id: 'chalk',
    name: '칠판',
    dark: true,
    bg: { base: '#2B3832', layers: [] },
    pattern: 'chalk',
    ui: {
      app: '#222D27', panel: '#28352E', text: '#EEF2EC', muted: '#AEBDB2', faint: '#2D3B33', border: '#36463D',
      accent: '#EEF2EC', accentText: '#222D27', hover: 'rgba(255,255,255,0.06)', canvasText: '#EEF2EC',
    },
    card: { shadow: '0 1px 2px rgba(0,0,0,0.3), 0 6px 16px rgba(0,0,0,0.3)', shadowHover: '0 2px 4px rgba(0,0,0,0.35), 0 12px 28px rgba(0,0,0,0.4)', radius: 3, deco: 'none', tilt: 0.5 },
    edge: { color: '#DCE3DA', conversation: '#F1DE9A', path: 'curve', anchor: 'nearest', sag: 0 },
  },
  {
    id: 'blueprint',
    name: '청사진',
    dark: true,
    bg: {
      base: '#1C4677',
      layers: [
        { image: 'linear-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)', size: 24 },
        { image: 'linear-gradient(90deg, rgba(255,255,255,0.09) 1px, transparent 1px)', size: 24 },
        { image: 'linear-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)', size: 120 },
        { image: 'linear-gradient(90deg, rgba(255,255,255,0.14) 1px, transparent 1px)', size: 120 },
      ],
    },
    ui: {
      app: '#173A63', panel: '#1B416E', text: '#F2F6FC', muted: '#B3C7E3', faint: '#1F4878', border: '#2B5285',
      accent: '#F2F6FC', accentText: '#173A63', hover: 'rgba(255,255,255,0.07)', canvasText: '#F2F6FC',
    },
    card: { shadow: '0 0 0 1px rgba(255,255,255,0.35), 0 6px 16px rgba(5,20,45,0.35)', shadowHover: '0 0 0 1px rgba(255,255,255,0.6), 0 10px 24px rgba(5,20,45,0.45)', radius: 2, deco: 'none', tilt: 0 },
    edge: { color: '#DCE8F7', conversation: '#FFFFFF', path: 'step', anchor: 'nearest', sag: 0 },
  },
];

export function getTheme(id: string): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

/** 확대 배율·이동량에 맞춘 바탕 스타일 */
export function bgStyle(t: Theme, zoom = 1, x = 0, y = 0): React.CSSProperties {
  return {
    backgroundColor: t.bg.base,
    backgroundImage: t.bg.layers.map((l) => l.image).join(', ') || 'none',
    backgroundSize: t.bg.layers.map((l) => `${l.size * zoom}px ${l.size * zoom}px`).join(', '),
    backgroundPosition: t.bg.layers.map(() => `${x}px ${y}px`).join(', '),
  };
}
