// 카드 사이의 선. 두 카드에서 가장 가까운 연결점끼리 잇는다.
// 코르크·타공판은 압정/집게(카드 위쪽 가운데)에서 늘어진 실·철사로 잇는다.
// 모양(곡선/직선/직각, 두께, 양 끝 모양, 점선)은 선마다 바꿀 수 있다.
import { memo } from 'react';
import { useInternalNode, type EdgeProps, type Edge as FlowEdge, type InternalNode } from '@xyflow/react';
import { useApp } from '../store';
import { getTheme } from '../data/themes';
import { nearestPair, curvePath, straightPath, stepPath, sagPath, endShape, endInset, type Rect, type PathGeo, type Anchor } from '../lib/geometry';
import type { EdgeKind, EdgeLook } from '../types';

export type ThemedEdgeType = FlowEdge<{ kind: EdgeKind; look?: Partial<EdgeLook> }, 'themed'>;

function rectOf(n: InternalNode): Rect {
  const p = n.internals.positionAbsolute;
  return { x: p.x, y: p.y, w: n.measured.width ?? 0, h: n.measured.height ?? 0 };
}

const DASH: Record<string, string | undefined> = { solid: undefined, dashed: '7 5', dotted: '0.5 4' };

function ThemedEdge({ id, source, target, data, selected }: EdgeProps<ThemedEdgeType>) {
  const theme = useApp((s) => getTheme(s.settings.themeId));
  const defaults = useApp((s) => s.settings.edgeDefaults);
  const sn = useInternalNode(source);
  const tn = useInternalNode(target);
  if (!sn || !tn || !sn.measured.width || !tn.measured.width) return null;

  const kind = data?.kind ?? 'link';
  const look: EdgeLook = { ...defaults[kind], ...data?.look };
  const a = rectOf(sn);
  const b = rectOf(tn);
  const themePath = theme.edge.path;
  const path = look.path === 'auto' ? themePath : look.path;
  const color = look.color ?? (kind === 'conversation' ? theme.edge.conversation : theme.edge.color);
  const w = look.width;

  let s: Anchor, t: Anchor;
  if (theme.edge.anchor === 'top') {
    // 압정·집게 자리에서 출발
    s = { x: a.x + a.w / 2, y: a.y + 4, side: 'top' };
    t = { x: b.x + b.w / 2, y: b.y + 4, side: 'top' };
  } else {
    [s, t] = nearestPair(a, b);
  }
  const build = (p: Anchor, q: Anchor): PathGeo =>
    path === 'sag' ? sagPath(p, q, theme.edge.sag) : path === 'straight' ? straightPath(p, q) : path === 'step' ? stepPath(p, q) : curvePath(p, q);

  // 1) 원래 끝점으로 방향을 구하고 2) 끝 모양 길이만큼 선을 짧게 다시 그린다 → 화살표 끝에 선이 튀어나오지 않음
  const full = build(s, t);
  const inS = theme.edge.anchor === 'top' ? 0 : endInset(look.start, w);
  const inT = theme.edge.anchor === 'top' ? 0 : endInset(look.end, w);
  const s2: Anchor = { ...s, x: s.x + Math.cos(full.startAngle) * inS, y: s.y + Math.sin(full.startAngle) * inS };
  const t2: Anchor = { ...t, x: t.x - Math.cos(full.endAngle) * inT, y: t.y - Math.sin(full.endAngle) * inT };
  const geo = inS || inT ? build(s2, t2) : full;

  // 압정·집게에서 잇는 테마는 선 끝이 카드 밑에 가려지므로, 방향 표시(화살표)를 선 한가운데에 그린다
  const pinned = theme.edge.anchor === 'top';
  const midAngle = Math.atan2(t.y - s.y, t.x - s.x);
  const endHead = pinned ? endShape(look.end === 'none' ? 'none' : 'arrow', full.mid, midAngle, w) : endShape(look.end, t, full.endAngle, w);
  const startHead = pinned ? null : endShape(look.start, s, full.startAngle + Math.PI, w);
  const isYarn = theme.id === 'cork' && path === 'sag';
  const isWire = theme.id === 'pegboard' && path === 'sag';

  return (
    <g className={`edge ${selected ? 'selected' : ''}`} data-id={id}>
      <path d={geo.d} fill="none" stroke="transparent" strokeWidth={16} className="react-flow__edge-interaction" />
      {selected && <path d={geo.d} fill="none" className="edge-halo" strokeWidth={w + 8} />}
      {(isYarn || isWire) && (
        <path d={geo.d} fill="none" stroke="rgba(40,20,5,0.22)" strokeWidth={w + 0.5} transform="translate(1.5,3)" strokeLinecap="round" />
      )}
      <path d={geo.d} fill="none" stroke={color} strokeWidth={w} strokeDasharray={DASH[look.dash]} strokeLinecap={look.end === 'arrow' || look.start === 'arrow' ? 'butt' : 'round'} strokeLinejoin="round" />
      {isYarn && <path d={geo.d} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={Math.max(0.6, w * 0.35)} strokeDasharray="1.2 2.6" />}
      {isWire && <path d={geo.d} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth={Math.max(0.5, w * 0.3)} transform="translate(-0.4,-0.5)" />}
      {endHead && <path d={endHead.d} fill={endHead.fill ? color : 'none'} stroke={endHead.fill ? 'none' : color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />}
      {startHead && <path d={startHead.d} fill={startHead.fill ? color : 'none'} stroke={startHead.fill ? 'none' : color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />}
    </g>
  );
}

export default memo(ThemedEdge);
