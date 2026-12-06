// 테마 바탕 무늬. 코르크·타공판·칠판은 SVG 도형(벡터)으로 그려서 아무리 확대해도 흐려지지 않는다.
// (예전에는 작은 그림을 바둑판처럼 늘려 붙여서 확대하면 뭉개졌다.)
// 무늬는 캔버스 좌표에 붙어 있어 확대·이동하면 카드와 함께 움직인다.
import { memo, useId, type ReactElement } from 'react';
import { bgStyle, type Theme } from '../data/themes';

/** 항상 같은 결과가 나오는 난수(매번 무늬가 바뀌지 않게) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 타일 가장자리에 걸친 도형은 반대편에도 그려서 이음매 없이 이어지게 한다 */
function wrapped(x: number, y: number, reach: number, W: number, H: number): [number, number][] {
  const xs = [x, ...(x < reach ? [x + W] : []), ...(x > W - reach ? [x - W] : [])];
  const ys = [y, ...(y < reach ? [y + H] : []), ...(y > H - reach ? [y - H] : [])];
  return xs.flatMap((px) => ys.map((py) => [px, py] as [number, number]));
}

interface Pattern {
  size: number;
  defs?: ReactElement;
  body: ReactElement;
}

/** 불규칙한 다각형(알갱이 모양) */
function blob(r: () => number, cx: number, cy: number, rad: number): string {
  const n = 5 + Math.floor(r() * 3);
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.6;
    const d = rad * (0.6 + r() * 0.5);
    pts.push(`${(cx + Math.cos(a) * d).toFixed(2)},${(cy + Math.sin(a) * d).toFixed(2)}`);
  }
  return pts.join(' ');
}

// ---------- 코르크: 촘촘히 뭉친 작은 알갱이(색 차이는 작게) + 군데군데 어두운 기공 ----------
function corkPattern(): Pattern {
  const W = 300;
  const r = rng(11);
  const tones = ['#BC946A', '#C49D73', '#CBA67C', '#B58C62', '#D2AF86', '#AF865C'];
  const els: ReactElement[] = [];
  let k = 0;
  for (let i = 0; i < 2300; i++) {
    const x = r() * W, y = r() * W;
    const rad = 1.5 + r() * 3;
    const fill = tones[Math.floor(r() * tones.length)];
    for (const [px, py] of wrapped(x, y, 5, W, W)) els.push(<polygon key={k++} points={blob(r, px, py, rad)} fill={fill} />);
  }
  for (let i = 0; i < 220; i++) {
    const x = r() * W, y = r() * W;
    const rad = 0.5 + r() * 1.3;
    for (const [px, py] of wrapped(x, y, 3, W, W)) els.push(<polygon key={k++} points={blob(r, px, py, rad)} fill="#7B5636" opacity={0.45 + r() * 0.35} />);
  }
  for (let i = 0; i < 160; i++) {
    const x = r() * W, y = r() * W;
    for (const [px, py] of wrapped(x, y, 2, W, W)) els.push(<circle key={k++} cx={px} cy={py} r={0.35 + r() * 0.7} fill="#EBD3AE" opacity={0.5} />);
  }
  return { size: W, body: <g>{els}</g> };
}

// ---------- 타공판: 따뜻한 흰색 도장 철판 + 1인치 간격의 구멍(은은한 깊이감) ----------
function pegboardPattern(id: string): Pattern {
  const P = 24; // 구멍 간격
  const R = 2.4; // 구멍 반지름
  const c = P / 2;
  return {
    size: P,
    defs: (
      <radialGradient id={`${id}-hole`} cx="50%" cy="28%" r="80%">
        <stop offset="0" stopColor="#2C2925" />
        <stop offset="0.75" stopColor="#433F39" />
        <stop offset="1" stopColor="#5F5B54" />
      </radialGradient>
    ),
    body: (
      <g>
        {/* 아래쪽 가장자리에 아주 옅게 맺히는 빛 */}
        <circle cx={c} cy={c + 0.55} r={R + 0.25} fill="rgba(255,255,255,0.55)" />
        <circle cx={c} cy={c} r={R} fill={`url(#${id}-hole)`} />
      </g>
    ),
  };
}

// ---------- 칠판: 구름처럼 번진 지우개 자국 + 분필 가루 ----------
function chalkPattern(id: string): Pattern {
  const W = 760;
  const r = rng(23);
  const els: ReactElement[] = [];
  let k = 0;
  for (let i = 0; i < 22; i++) {
    const x = r() * W, y = r() * W;
    const rx = 70 + r() * 150, ry = rx * (0.45 + r() * 0.45), rot = r() * 180;
    const op = 0.4 + r() * 0.6;
    for (const [px, py] of wrapped(x, y, 230, W, W))
      els.push(<ellipse key={k++} cx={px} cy={py} rx={rx} ry={ry} transform={`rotate(${rot} ${px} ${py})`} fill={`url(#${id}-smudge)`} opacity={op} />);
  }
  for (let i = 0; i < 900; i++) {
    els.push(<circle key={k++} cx={r() * W} cy={r() * W} r={0.25 + r() * 0.7} fill="#fff" opacity={0.04 + r() * 0.12} />);
  }
  return {
    size: W,
    defs: (
      <radialGradient id={`${id}-smudge`}>
        <stop offset="0" stopColor="#fff" stopOpacity="0.07" />
        <stop offset="0.55" stopColor="#fff" stopOpacity="0.045" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
    ),
    body: <g>{els}</g>,
  };
}

const cache = new Map<string, Pattern>();
function patternFor(theme: Theme, id: string): Pattern | null {
  const key = `${theme.id}:${id}`;
  if (cache.has(key)) return cache.get(key)!;
  const p = theme.pattern === 'cork' ? corkPattern() : theme.pattern === 'pegboard' ? pegboardPattern(id) : theme.pattern === 'chalk' ? chalkPattern(id) : null;
  if (p) cache.set(key, p);
  return p;
}

/** 바탕: 기본 색 + (CSS 무늬 또는 SVG 무늬). x·y·zoom은 캔버스 이동량·배율 */
function ThemeBackground({ theme, x = 0, y = 0, zoom = 1, className = 'canvas-bg' }: { theme: Theme; x?: number; y?: number; zoom?: number; className?: string }) {
  const rid = useId().replace(/:/g, '');
  const id = `bg${rid}`;
  const pat = patternFor(theme, id);
  if (!pat) return <div className={className} style={bgStyle(theme, zoom, x, y)} />;
  return (
    <div className={className} style={{ backgroundColor: theme.bg.base }}>
      <svg width="100%" height="100%" style={{ display: 'block' }}>
        <defs>
          {pat.defs}
          <pattern id={id} patternUnits="userSpaceOnUse" width={pat.size} height={pat.size} patternTransform={`translate(${x} ${y}) scale(${zoom})`}>
            {pat.body}
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    </div>
  );
}

export default memo(ThemeBackground);
