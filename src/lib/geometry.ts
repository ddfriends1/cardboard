// 선 그리기 계산: 카드 둘레의 연결점, 가장 가까운 점 고르기, 곡선/직선/직각 경로, 끝 모양.

export type Side = 'top' | 'right' | 'bottom' | 'left';
export interface Pt { x: number; y: number }
export interface Anchor extends Pt { side: Side; t?: number }
export interface Rect { x: number; y: number; w: number; h: number }

/** 한 변에 놓는 연결점 위치 비율 (변마다 4개 → 카드 하나에 16개) */
export const HANDLE_RATIOS = [0.15, 0.38, 0.62, 0.85];

const NORMAL: Record<Side, Pt> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

export function anchors(r: Rect): Anchor[] {
  const out: Anchor[] = [];
  for (const t of HANDLE_RATIOS) {
    out.push({ x: r.x + r.w * t, y: r.y, side: 'top', t });
    out.push({ x: r.x + r.w, y: r.y + r.h * t, side: 'right', t });
    out.push({ x: r.x + r.w * t, y: r.y + r.h, side: 'bottom', t });
    out.push({ x: r.x, y: r.y + r.h * t, side: 'left', t });
  }
  return out;
}

/** 카드 둘레의 한 점(변 + 비율 0~1) */
export function anchorAt(r: Rect, side: Side, k: number): Anchor {
  const v = Math.min(1, Math.max(0, k));
  if (side === 'top') return { x: r.x + r.w * v, y: r.y, side, t: v };
  if (side === 'bottom') return { x: r.x + r.w * v, y: r.y + r.h, side, t: v };
  if (side === 'left') return { x: r.x, y: r.y + r.h * v, side, t: v };
  return { x: r.x + r.w, y: r.y + r.h * v, side, t: v };
}

/** 마우스 위치에서 가장 가까운 카드 둘레의 점 (선 끝을 끌어 옮길 때) */
export function nearestOnPerimeter(r: Rect, p: Pt): Anchor {
  const cands: Anchor[] = [
    anchorAt(r, 'top', (p.x - r.x) / r.w),
    anchorAt(r, 'bottom', (p.x - r.x) / r.w),
    anchorAt(r, 'left', (p.y - r.y) / r.h),
    anchorAt(r, 'right', (p.y - r.y) / r.h),
  ];
  return cands.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a));
}

/**
 * 두 카드 사이에서 가장 가까운 연결점 한 쌍.
 * 서로를 향한 변을 우선하도록, 바깥을 향하지 않는 점에는 약간의 벌점을 준다.
 */
export function nearestPair(a: Rect, b: Rect): [Anchor, Anchor] {
  const A = anchors(a);
  const B = anchors(b);
  let best: [Anchor, Anchor] = [A[0], B[0]];
  let bestScore = Infinity;
  for (const p of A)
    for (const q of B) {
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const np = NORMAL[p.side];
      const nq = NORMAL[q.side];
      // 연결점이 상대 쪽을 바라볼수록 점수가 좋다
      const facing = (np.x * dx + np.y * dy) / d - (nq.x * dx + nq.y * dy) / d; // -2 ~ 2
      // 거리가 비슷하면 변의 가운데에 가까운 점을 고른다
      const centered = (Math.abs((p.t ?? 0.5) - 0.5) + Math.abs((q.t ?? 0.5) - 0.5)) * 14;
      const score = d * (1 + (2 - facing) * 0.12) + centered;
      if (score < bestScore) {
        bestScore = score;
        best = [p, q];
      }
    }
  return best;
}

export interface PathGeo {
  d: string;
  /** 시작점에서 선이 나가는 방향(라디안) */
  startAngle: number;
  /** 끝점으로 들어오는 방향(라디안) */
  endAngle: number;
  mid: Pt;
  /** 2차 곡선의 조절점(처진 실 등) — 선 위의 점을 구할 때 씀 */
  ctrl?: Pt;
}

/** 2차 곡선 위의 점과 그 점에서의 방향 */
export function quadAt(s: Pt, c: Pt, t: Pt, u: number): { p: Pt; angle: number } {
  const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, d = u * u;
  const p = { x: a * s.x + b * c.x + d * t.x, y: a * s.y + b * c.y + d * t.y };
  const dx = 2 * (1 - u) * (c.x - s.x) + 2 * u * (t.x - c.x);
  const dy = 2 * (1 - u) * (c.y - s.y) + 2 * u * (t.y - c.y);
  return { p, angle: Math.atan2(dy, dx) };
}

function quadGeo(s: Pt, c: Pt, t: Pt): PathGeo {
  return {
    d: `M${s.x},${s.y} Q${c.x},${c.y} ${t.x},${t.y}`,
    startAngle: Math.atan2(c.y - s.y, c.x - s.x),
    endAngle: Math.atan2(t.y - c.y, t.x - c.x),
    mid: quadAt(s, c, t, 0.5).p,
    ctrl: c,
  };
}

/** bend = 사용자가 끌어 옮긴 만큼(가운데 점 기준). 직선은 그 점을 지나는 완만한 곡선이 된다 */
export function straightPath(s: Pt, t: Pt, bend?: Pt): PathGeo {
  if (bend && (bend.x || bend.y)) return quadGeo(s, { x: (s.x + t.x) / 2 + bend.x * 2, y: (s.y + t.y) / 2 + bend.y * 2 }, t);
  const a = Math.atan2(t.y - s.y, t.x - s.x);
  return { d: `M${s.x},${s.y} L${t.x},${t.y}`, startAngle: a, endAngle: a, mid: { x: (s.x + t.x) / 2, y: (s.y + t.y) / 2 } };
}

export function curvePath(s: Anchor, t: Anchor, bend?: Pt): PathGeo {
  const k = Math.min(160, Math.max(30, Math.hypot(t.x - s.x, t.y - s.y) * 0.4));
  // 가운데가 bend만큼 움직이도록 두 조절점을 함께 옮긴다(3차 곡선 가운데 = 조절점 이동량의 0.75배)
  const bx = (bend?.x ?? 0) / 0.75, by = (bend?.y ?? 0) / 0.75;
  const c1 = { x: s.x + NORMAL[s.side].x * k + bx, y: s.y + NORMAL[s.side].y * k + by };
  const c2 = { x: t.x + NORMAL[t.side].x * k + bx, y: t.y + NORMAL[t.side].y * k + by };
  const mid = {
    x: 0.125 * s.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * t.x,
    y: 0.125 * s.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * t.y,
  };
  return {
    d: `M${s.x},${s.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${t.x},${t.y}`,
    startAngle: Math.atan2(c1.y - s.y, c1.x - s.x),
    endAngle: Math.atan2(t.y - c2.y, t.x - c2.x),
    mid,
  };
}

/** 처진 실/철사: 두 점 사이를 아래로 늘어지게 */
export function sagPath(s: Pt, t: Pt, ratio: number, bend?: Pt): PathGeo {
  const dist = Math.hypot(t.x - s.x, t.y - s.y);
  const c = { x: (s.x + t.x) / 2 + (bend?.x ?? 0) * 2, y: (s.y + t.y) / 2 + Math.min(140, dist * ratio) + (bend?.y ?? 0) * 2 };
  return quadGeo(s, c, t);
}

/** 90도로 꺾이는 선 (모서리는 살짝 둥글게) */
export function stepPath(s: Anchor, t: Anchor, bend?: Pt, radius = 8): PathGeo {
  const out = 18;
  const p1 = { x: s.x + NORMAL[s.side].x * out, y: s.y + NORMAL[s.side].y * out };
  const p2 = { x: t.x + NORMAL[t.side].x * out, y: t.y + NORMAL[t.side].y * out };
  const horizontal = s.side === 'left' || s.side === 'right';
  const pts: Pt[] = [s, p1];
  if (horizontal) {
    const mx = (p1.x + p2.x) / 2 + (bend?.x ?? 0);
    // 끝이 위·아래 변이면 기본은 한 번 꺾기, 사용자가 옮겼으면 세로 구간을 그만큼 옮긴다
    if (t.side === 'left' || t.side === 'right' || bend?.x) pts.push({ x: mx, y: p1.y }, { x: mx, y: p2.y });
    else pts.push({ x: p2.x, y: p1.y });
  } else {
    const my = (p1.y + p2.y) / 2 + (bend?.y ?? 0);
    if (t.side === 'top' || t.side === 'bottom' || bend?.y) pts.push({ x: p1.x, y: my }, { x: p2.x, y: my });
    else pts.push({ x: p1.x, y: p2.y });
  }
  pts.push(p2, t);
  // 같은 점·일직선 점 정리
  const clean = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 0.5);
  let d = `M${clean[0].x},${clean[0].y}`;
  for (let i = 1; i < clean.length - 1; i++) {
    const a = clean[i - 1], b = clean[i], c = clean[i + 1];
    const r = Math.min(radius, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const u1 = unit(a, b), u2 = unit(b, c);
    d += ` L${b.x - u1.x * r},${b.y - u1.y * r} Q${b.x},${b.y} ${b.x + u2.x * r},${b.y + u2.y * r}`;
  }
  const last = clean[clean.length - 1];
  d += ` L${last.x},${last.y}`;
  const m = Math.floor(clean.length / 2);
  return {
    d,
    startAngle: Math.atan2(NORMAL[s.side].y, NORMAL[s.side].x),
    endAngle: Math.atan2(-NORMAL[t.side].y, -NORMAL[t.side].x),
    mid: { x: (clean[m - 1].x + clean[m].x) / 2, y: (clean[m - 1].y + clean[m].y) / 2 },
  };
}

function unit(a: Pt, b: Pt): Pt {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
}

/**
 * 끝 모양이 차지하는 길이: 선을 이만큼 짧게 그려야 화살표 끝(뾰족한 곳)에 선이 삐져나오지 않는다.
 * (둥근 선 끝이 두께의 절반만큼 더 나가는 것까지 계산)
 */
export function endInset(kind: string, w: number): number {
  const s = 5 + w * 2.2;
  switch (kind) {
    case 'arrow':
      return s * Math.cos(0.42) - 0.5;
    case 'open':
      return w * 0.9;
    case 'dot':
      return 2 + w;
    default:
      return 0;
  }
}

/** 끝 모양 그리기용 경로. angle = 선이 그 끝점으로 "들어오는" 방향 */
export function endShape(kind: string, p: Pt, angle: number, w: number): { d: string; fill: boolean } | null {
  const s = 5 + w * 2.2;
  const pt = (a: number, r: number) => `${p.x + Math.cos(a) * r},${p.y + Math.sin(a) * r}`;
  switch (kind) {
    case 'arrow':
      return { d: `M${pt(angle + Math.PI - 0.42, s)} L${p.x},${p.y} L${pt(angle + Math.PI + 0.42, s)} Z`, fill: true };
    case 'open':
      return { d: `M${pt(angle + Math.PI - 0.5, s)} L${p.x},${p.y} L${pt(angle + Math.PI + 0.5, s)}`, fill: false };
    case 'dot': {
      const r = 2 + w;
      return { d: `M${p.x - r},${p.y} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0`, fill: true };
    }
    case 'bar':
      return { d: `M${pt(angle + Math.PI / 2, s * 0.6)} L${pt(angle - Math.PI / 2, s * 0.6)}`, fill: false };
    default:
      return null;
  }
}

/** 문자열에서 0~1 사이의 고정된 난수 (카드 기울기 등) */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/** 3차 곡선 경로(M … C …) 위의 점들 (겹침 검사용) */
export function samplePath(d: string, n = 40): Pt[] {
  const v = d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g)!.map(Number);
  const [x0, y0, x1, y1, x2, y2, x3, y3] = v;
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    const a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, e = u ** 3;
    return { x: a * x0 + b * x1 + c * x2 + e * x3, y: a * y0 + b * y1 + c * y2 + e * y3 };
  });
}
