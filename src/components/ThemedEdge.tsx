// 카드 사이의 선.
// - 기본: 두 카드에서 가장 가까운 연결점끼리 잇는다. 코르크·타공판은 압정/집게에서 늘어진 실·철사로 잇는다.
// - 모양(곡선/직선/직각, 두께, 양 끝 모양, 점선)은 선마다 바꿀 수 있다.
// - 선을 고르면 양 끝과 가운데에 손잡이가 생긴다: 끝을 끌면 카드 둘레의 원하는 곳으로 옮겨지고,
//   가운데를 끌면 선이 휘어 겹친 선을 비켜 놓을 수 있다. 손잡이를 두 번 누르면 자동으로 돌아간다.
import { memo, useState } from 'react';
import { EdgeLabelRenderer, useInternalNode, useReactFlow, type EdgeProps, type Edge as FlowEdge, type InternalNode } from '@xyflow/react';
import { useApp } from '../store';
import { getTheme } from '../data/themes';
import {
  nearestPair, curvePath, straightPath, stepPath, sagPath, endShape, endInset, anchorAt, nearestOnPerimeter, quadAt,
  type Rect, type PathGeo, type Anchor, type Pt,
} from '../lib/geometry';
import type { EdgeEndPos, EdgeKind, EdgeLook } from '../types';

export type ThemedEdgeType = FlowEdge<{ kind: EdgeKind; look?: Partial<EdgeLook>; ends?: { s?: EdgeEndPos; t?: EdgeEndPos }; bend?: Pt }, 'themed'>;

function rectOf(n: InternalNode): Rect {
  const p = n.internals.positionAbsolute;
  return { x: p.x, y: p.y, w: n.measured.width ?? 0, h: n.measured.height ?? 0 };
}

const DASH: Record<string, string | undefined> = { solid: undefined, dashed: '7 5', dotted: '0.5 4' };

type Drag = { which: 's' | 't' | 'mid'; pos: Pt } | null;

function ThemedEdge({ id, source, target, data, selected }: EdgeProps<ThemedEdgeType>) {
  const theme = useApp((s) => getTheme(s.settings.themeId));
  const defaults = useApp((s) => s.settings.edgeDefaults);
  const tabId = useApp((s) => s.activeTabId);
  // 손잡이는 선 하나만 골랐을 때만(여러 선을 고르면 화면이 손잡이로 뒤덮인다)
  const single = useApp((s) => s.selectedEdgeId === id);
  const { screenToFlowPosition } = useReactFlow();
  const sn = useInternalNode(source);
  const tn = useInternalNode(target);
  const [drag, setDrag] = useState<Drag>(null);
  if (!sn || !tn || !sn.measured.width || !tn.measured.width) return null;

  const kind = data?.kind ?? 'link';
  const look: EdgeLook = { ...defaults[kind], ...data?.look };
  const a = rectOf(sn);
  const b = rectOf(tn);
  // 압정·집게 테마에서 '테마 기본' 경로일 때만 압정에서 늘어진 실로 잇는다.
  // 곡선·직선·직각을 직접 고르면 다른 테마처럼 카드 둘레에서 잇는다(압정끼리 직각으로 잇는 건 말이 안 되므로).
  const pinned = theme.edge.anchor === 'top' && look.path === 'auto';
  const path = look.path === 'auto' ? theme.edge.path : look.path;
  const color = look.color ?? (kind === 'conversation' ? theme.edge.conversation : theme.edge.color);
  const w = look.width;

  // 선 끝 위치: 사용자가 정한 곳 > (압정 테마) 압정 > 가장 가까운 점
  const ends = { ...data?.ends };
  if (drag?.which === 's') ends.s = posOf(nearestOnPerimeter(a, drag.pos));
  if (drag?.which === 't') ends.t = posOf(nearestOnPerimeter(b, drag.pos));
  let s: Anchor, t: Anchor;
  if (pinned && !ends.s && !ends.t) {
    s = { x: a.x + a.w / 2, y: a.y + 4, side: 'top' };
    t = { x: b.x + b.w / 2, y: b.y + 4, side: 'top' };
  } else {
    const [ns, nt] = nearestPair(a, b);
    s = ends.s ? anchorAt(a, ends.s.side, ends.s.t) : ns;
    t = ends.t ? anchorAt(b, ends.t.side, ends.t.t) : nt;
  }

  const build = (p: Anchor, q: Anchor, bend?: Pt): PathGeo =>
    path === 'sag' ? sagPath(p, q, theme.edge.sag, bend) : path === 'straight' ? straightPath(p, q, bend) : path === 'step' ? stepPath(p, q, bend) : curvePath(p, q, bend);

  const base = build(s, t); // 휘기 전 기본 모양(가운데 손잡이 기준점)
  const bend = drag?.which === 'mid' ? { x: drag.pos.x - base.mid.x, y: drag.pos.y - base.mid.y } : data?.bend;
  const full = bend ? build(s, t, bend) : base;

  let geo = full;
  let startHead: ReturnType<typeof endShape> = null;
  let endHead: ReturnType<typeof endShape> = null;
  const pinnedEnds = pinned && !ends.s && !ends.t;
  if (pinnedEnds && full.ctrl) {
    // 압정에서 나온 실은 처음·끝 부분이 카드 밑으로 지나가 가려진다.
    // 그래서 끝 모양은 실이 카드 밖으로 나온 첫 지점(조금 더 바깥)에 그린다.
    const inside = (q: Pt, r: Rect) => q.x > r.x - 2 && q.x < r.x + r.w + 2 && q.y > r.y - 8 && q.y < r.y + r.h + 2;
    const along = (fromEnd: boolean) => {
      const rect = fromEnd ? b : a;
      let u = fromEnd ? 1 : 0;
      const step = fromEnd ? -0.005 : 0.005;
      // 카드(와 압정) 영역을 벗어날 때까지
      const ok = (x: number) => x >= 0 && x <= 1;
      while (ok(u + step) && inside(quadAt(s, full.ctrl!, t, u).p, rect)) u += step;
      // 거기서 조금 더 바깥으로
      const out = quadAt(s, full.ctrl!, t, u).p;
      for (let i = 0; i < 40 && ok(u + step); i++) {
        const q = quadAt(s, full.ctrl!, t, u).p;
        if (Math.hypot(q.x - out.x, q.y - out.y) >= 6 + w) break;
        u += step;
      }
      return quadAt(s, full.ctrl!, t, Math.min(1, Math.max(0, u)));
    };
    const e = along(true);
    const st = along(false);
    endHead = endShape(look.end, e.p, e.angle, w);
    startHead = endShape(look.start, st.p, st.angle + Math.PI, w);
  } else {
    // 원래 끝점으로 방향을 구하고, 끝 모양 길이만큼 선을 짧게 다시 그린다 → 화살표 끝에 선이 튀어나오지 않음
    const inS = endInset(look.start, w);
    const inT = endInset(look.end, w);
    const s2: Anchor = { ...s, x: s.x + Math.cos(full.startAngle) * inS, y: s.y + Math.sin(full.startAngle) * inS };
    const t2: Anchor = { ...t, x: t.x - Math.cos(full.endAngle) * inT, y: t.y - Math.sin(full.endAngle) * inT };
    if (inS || inT) geo = build(s2, t2, bend);
    endHead = endShape(look.end, t, full.endAngle, w);
    startHead = endShape(look.start, s, full.startAngle + Math.PI, w);
  }

  const isYarn = theme.id === 'cork';
  const isWire = theme.id === 'pegboard';

  // 손잡이 끌기
  const startDrag = (which: 's' | 't' | 'mid') => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    setDrag({ which, pos: screenToFlowPosition({ x: e.clientX, y: e.clientY }) });
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    setDrag({ which: drag.which, pos: screenToFlowPosition({ x: e.clientX, y: e.clientY }) });
  };
  const endDrag = () => {
    if (!drag || !tabId) return;
    const app = useApp.getState();
    if (drag.which === 'mid') app.setEdgeGeometry(tabId, id, { bend });
    else app.setEdgeGeometry(tabId, id, { ends: { ...data?.ends, [drag.which]: drag.which === 's' ? ends.s : ends.t } });
    setDrag(null);
  };
  const reset = (which: 's' | 't' | 'mid') => () => {
    if (!tabId) return;
    const app = useApp.getState();
    if (which === 'mid') app.setEdgeGeometry(tabId, id, { bend: undefined });
    else {
      const next = { ...data?.ends };
      delete next[which];
      app.setEdgeGeometry(tabId, id, { ends: next });
    }
  };
  // (컴포넌트가 아니라 함수로 그린다: 끄는 동안 다시 그려져도 같은 요소가 유지되어야 끌기가 끊기지 않음)
  const grip = (which: 's' | 't' | 'mid', p: Pt, title: string) => (
    <div
      key={which}
      className={`edge-grip nodrag nopan ${which === 'mid' ? 'mid' : ''} ${(which === 'mid' ? data?.bend : data?.ends?.[which]) ? 'set' : ''}`}
      style={{ transform: `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)` }}
      title={title}
      onPointerDown={startDrag(which)}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onDoubleClick={reset(which)}
    />
  );

  return (
    <>
      <g className={`edge ${selected ? 'selected' : ''}`} data-id={id}>
        <path d={full.d} fill="none" stroke="transparent" strokeWidth={16} className="react-flow__edge-interaction" />
        {selected && <path d={geo.d} fill="none" className="edge-halo" strokeWidth={w + 8} />}
        {(isYarn || isWire) && (
          <path d={geo.d} fill="none" stroke="rgba(40,20,5,0.22)" strokeWidth={w + 0.5} transform="translate(1.5,3)" strokeLinecap="round" />
        )}
        <path d={geo.d} fill="none" stroke={color} strokeWidth={w} strokeDasharray={DASH[look.dash]} strokeLinecap={pinnedEnds || (look.end !== 'arrow' && look.start !== 'arrow') ? 'round' : 'butt'} strokeLinejoin="round" />
        {isYarn && <path d={geo.d} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={Math.max(0.6, w * 0.35)} strokeDasharray="1.2 2.6" />}
        {isWire && <path d={geo.d} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth={Math.max(0.5, w * 0.3)} transform="translate(-0.4,-0.5)" />}
        {endHead && <path d={endHead.d} fill={endHead.fill ? color : 'none'} stroke={endHead.fill ? 'none' : color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />}
        {startHead && <path d={startHead.d} fill={startHead.fill ? color : 'none'} stroke={startHead.fill ? 'none' : color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />}
      </g>
      {selected && single && (
        <EdgeLabelRenderer>
          {grip('s', s, '끌어서 선 시작 위치 옮기기 · 두 번 누르면 자동')}
          {grip('t', t, '끌어서 선 끝 위치 옮기기 · 두 번 누르면 자동')}
          {grip('mid', full.mid, '끌어서 선 휘기(겹친 선 비키기) · 두 번 누르면 원래대로')}
        </EdgeLabelRenderer>
      )}
    </>
  );
}

function posOf(a: Anchor): EdgeEndPos {
  return { side: a.side, t: Math.round((a.t ?? 0.5) * 1000) / 1000 };
}

export default memo(ThemedEdge);
