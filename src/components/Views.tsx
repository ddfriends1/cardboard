// 캔버스 외의 보기: 그래프(전체 연결망), 타임라인(사건), 보드(탭별 칸반), 복습(플래시카드·공부/연구 전용)
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, categoryOf } from '../store';
import { connections } from '../lib/links';
import { textColorFor } from '../lib/color';
import { plainText, markdownToHtml } from '../lib/markdown';
import { getTheme } from '../data/themes';
import ThemeBackground from './ThemeBackground';
import { AI_CATEGORY_ID } from '../data/projectTypes';
import type { Card, ProjectBundle } from '../types';

const colorOf = (b: ProjectBundle, c: Card) => c.color ?? categoryOf(b, c).color;
const labelOf = (c: Card) => c.title || plainText(c.body).split('\n')[0].slice(0, 24);

/** 보기 뒤에 깔리는 테마 바탕 (그래프는 확대·이동을 따라감) */
export function ViewBg({ x = 0, y = 0, zoom = 1 }: { x?: number; y?: number; zoom?: number }) {
  const themeId = useApp((s) => s.settings.themeId);
  return <ThemeBackground theme={getTheme(themeId)} x={x} y={y} zoom={zoom} className="view-bg" />;
}

// ---------------- 그래프 ----------------
interface Sim { x: number; y: number; vx: number; vy: number; fixed?: boolean }

/** 힘 기반 배치: 서로 밀어내고(겹침 방지), 링크로 당기고, 가운데로 모은다. 결과가 매번 같도록 초기 위치를 고정 */
function layout(ids: string[], links: [string, string][], prev: Record<string, Sim>): Record<string, Sim> {
  const p: Record<string, Sim> = {};
  const n = ids.length;
  ids.forEach((id, i) => {
    if (prev[id]) p[id] = { ...prev[id], vx: 0, vy: 0 };
    else {
      const a = i * 2.39996; // 황금각 나선: 처음부터 고르게 퍼짐
      const r = 30 * Math.sqrt(i + 1);
      p[id] = { x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0 };
    }
  });
  const RADIUS = 46;
  let alpha = 1;
  for (let step = 0; step < 360; step++) {
    alpha *= 0.985;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const A = p[ids[i]], B = p[ids[j]];
        let dx = B.x - A.x, dy = B.y - A.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) { dx = 0.01 * (i - j); dy = 0.01; d = 0.015; }
        const rep = (1800 / (d * d)) * alpha;
        const col = d < RADIUS * 2 ? (RADIUS * 2 - d) * 0.25 : 0;
        const f = rep + col;
        const ux = dx / d, uy = dy / d;
        A.vx -= ux * f; A.vy -= uy * f;
        B.vx += ux * f; B.vy += uy * f;
      }
    for (const [a, b] of links) {
      const A = p[a], B = p[b];
      const dx = B.x - A.x, dy = B.y - A.y;
      const d = Math.hypot(dx, dy) || 1;
      const f = (d - 140) * 0.02 * alpha;
      A.vx += (dx / d) * f; A.vy += (dy / d) * f;
      B.vx -= (dx / d) * f; B.vy -= (dy / d) * f;
    }
    for (const id of ids) {
      const s = p[id];
      if (s.fixed) { s.vx = s.vy = 0; continue; }
      s.vx -= s.x * 0.004 * alpha;
      s.vy -= s.y * 0.004 * alpha;
      s.vx *= 0.6; s.vy *= 0.6;
      s.x += Math.max(-30, Math.min(30, s.vx));
      s.y += Math.max(-30, Math.min(30, s.vy));
    }
  }
  return p;
}

export function GraphView() {
  const bundle = useApp((s) => s.bundle)!;
  const focusCard = useApp((s) => s.focusCard);
  const [hideAi, setHideAi] = useState(true);
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [pos, setPos] = useState<Record<string, Sim>>({});
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const [hover, setHover] = useState<string | null>(null);
  const drag = useRef<{ kind: 'pan' | 'node'; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);

  const { ids, links } = useMemo(() => {
    const ids = Object.keys(bundle.cards).filter((id) => !hideAi || bundle.cards[id].categoryId !== AI_CATEGORY_ID).sort();
    const set = new Set(ids);
    const seen = new Set<string>();
    const links: [string, string][] = [];
    for (const id of ids)
      for (const o of connections(id, bundle).out) {
        const k = [id, o].sort().join('|');
        if (set.has(o) && !seen.has(k)) {
          seen.add(k);
          links.push([id, o]);
        }
      }
    return { ids, links };
  }, [bundle, hideAi]);

  const key = ids.join(',') + '#' + links.map((l) => l.join('-')).join(',');
  useEffect(() => {
    setPos((prev) => layout(ids, links, prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 처음 배치되면 화면에 맞추기
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !size.w || !ids.length || !pos[ids[0]]) return;
    fitted.current = true;
    const xs = ids.map((i) => pos[i]?.x ?? 0), ys = ids.map((i) => pos[i]?.y ?? 0);
    const w = Math.max(...xs) - Math.min(...xs) + 200, h = Math.max(...ys) - Math.min(...ys) + 160;
    const k = Math.min(1.4, size.w / w, size.h / h);
    setView({ k, x: size.w / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * k, y: size.h / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2) * k });
  }, [size, pos, ids]);

  const onWheel = (e: React.WheelEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    if (e.ctrlKey || e.metaKey) {
      const k = Math.min(3, Math.max(0.15, view.k * Math.exp(-e.deltaY * 0.01)));
      setView({ k, x: mx - ((mx - view.x) * k) / view.k, y: my - ((my - view.y) * k) / view.k });
    } else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (d.kind === 'pan') setView((v) => ({ ...v, x: d.ox + dx, y: d.oy + dy }));
    else if (d.id) setPos((p) => ({ ...p, [d.id!]: { ...p[d.id!], x: d.ox + dx / view.k, y: d.oy + dy / view.k, fixed: true } }));
  };

  const near = hover ? new Set([hover, ...links.filter((l) => l.includes(hover)).flat()]) : null;
  const degree = (id: string) => links.reduce((n, l) => n + (l.includes(id) ? 1 : 0), 0);
  const radius = (id: string) => 5 + Math.min(9, degree(id) * 1.6);

  // 이름표 배치: 마우스를 올린 카드 → 연결이 많은 카드 순으로 놓고, 이미 놓인 이름표·점과 겹치면 숨긴다.
  const labels = useMemo(() => {
    const FS = 11.5;
    const textW = (s: string) => [...s].reduce((w, ch) => w + (/[\u3131-\uD79D\u4E00-\u9FFF]/.test(ch) ? FS * 0.98 : FS * 0.58), 0);
    const boxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
    // 점(원)도 가리면 안 되므로 먼저 장애물로 넣는다
    for (const id of ids) {
      const p = pos[id];
      if (!p) continue;
      const sx = p.x * view.k + view.x, sy = p.y * view.k + view.y, r = radius(id) * view.k;
      boxes.push({ x1: sx - r, y1: sy - r, x2: sx + r, y2: sy + r });
    }
    const order = [...ids].sort((a, b) => (a === hover ? -1 : b === hover ? 1 : degree(b) - degree(a) || a.localeCompare(b)));
    const out: { id: string; x: number; y: number; w: number; index: string; text: string; hover: boolean }[] = [];
    for (const id of order) {
      const c = bundle.cards[id], p = pos[id];
      if (!c || !p) continue;
      const isHover = id === hover;
      if (!isHover && view.k < 0.35) continue;
      const text = labelOf(c).slice(0, isHover ? 40 : 18);
      const w = textW(c.index) * 0.85 + (text ? textW(' ' + text) : 0);
      const x = p.x * view.k + view.x, y = p.y * view.k + view.y + radius(id) * view.k + 15;
      const box = { x1: x - w / 2 - 3, y1: y - 12, x2: x + w / 2 + 3, y2: y + 5 };
      const hit = boxes.some((b) => b.x1 < box.x2 && b.x2 > box.x1 && b.y1 < box.y2 && b.y2 > box.y1);
      if (hit && !isHover) continue;
      boxes.push(box);
      out.push({ id, x, y, w, index: c.index, text, hover: isHover });
    }
    // 마우스 올린 이름표는 맨 위에 그리도록 마지막으로
    return out.sort((a, b) => Number(a.hover) - Number(b.hover));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, pos, view, hover, bundle.cards, links]);

  return (
    <div
      className="graph"
      ref={wrap}
      onWheel={onWheel}
      onPointerDown={(e) => {
        drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, moved: false };
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={() => (drag.current = null)}
    >
      <ViewBg x={view.x} y={view.y} zoom={view.k} />
      <div className="view-bar floating">
        <label className="check">
          <input type="checkbox" checked={hideAi} onChange={(e) => setHideAi(e.target.checked)} /> Claude 답변 숨기기
        </label>
        <span className="hint">끌어서 이동 · ⌘+스크롤로 확대 · 점을 끌어 옮기기</span>
      </div>
      {size.w > 0 && (
        <svg width={size.w} height={size.h}>
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {links.map(([a, b]) =>
              pos[a] && pos[b] ? (
                <line key={a + b} x1={pos[a].x} y1={pos[a].y} x2={pos[b].x} y2={pos[b].y} className={`g-link ${near ? (near.has(a) && near.has(b) ? 'hi' : 'dim') : ''}`} strokeWidth={1.2 / view.k} />
              ) : null,
            )}
            {ids.map((id) => {
              const c = bundle.cards[id];
              const p = pos[id];
              if (!p || !c) return null;
              const r = radius(id);
              return (
                <g
                  key={id}
                  transform={`translate(${p.x},${p.y})`}
                  className={`g-node ${near && !near.has(id) ? 'dim' : ''}`}
                  onMouseEnter={() => setHover(id)}
                  onMouseLeave={() => setHover(null)}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    drag.current = { kind: 'node', id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false };
                    wrap.current!.setPointerCapture(e.pointerId);
                  }}
                  onPointerUp={() => {
                    if (drag.current && !drag.current.moved) focusCard(id);
                    drag.current = null;
                  }}
                >
                  <circle r={r} fill={colorOf(bundle, c)} />
                </g>
              );
            })}
          </g>
          {/* 이름표는 화면 좌표에 고정 크기로, 서로 겹치면 덜 중요한 쪽을 숨긴다(글자가 글자를 가리지 않게) */}
          <g className="g-labels">
            {labels.map((l) => (
              <g key={l.id} className={`g-label ${l.hover ? 'hover' : ''} ${near && !near.has(l.id) ? 'dim' : ''}`}>
                {l.hover && <rect x={l.x - l.w / 2 - 6} y={l.y - 12} width={l.w + 12} height={19} rx={5} />}
                <text x={l.x} y={l.y}>
                  <tspan className="g-idx">{l.index}</tspan>
                  {l.text ? ` ${l.text}` : ''}
                </text>
              </g>
            ))}
          </g>
        </svg>
      )}
      {ids.length === 0 && <div className="empty-center">카드가 없습니다.</div>}
    </div>
  );
}

// ---------------- 타임라인 ----------------
export function TimelineView() {
  const bundle = useApp((s) => s.bundle)!;
  const focusCard = useApp((s) => s.focusCard);
  const cats = bundle.project.categories.filter((c) => c.id !== AI_CATEGORY_ID);
  const TIME_FIELDS = ['언제', '날짜', '연도', '시간', '시대'];
  // 시간 속성을 가진 카테고리(사건·실험·자료 등)를 먼저 고른다
  const [catId, setCatId] = useState(
    cats.find((c) => c.prefix === 'EV')?.id ?? cats.find((c) => c.fields.some((f) => TIME_FIELDS.includes(f)))?.id ?? cats[0].id,
  );
  const when = (c: Card) => TIME_FIELDS.map((f) => c.fields[f]).find((v) => v?.trim()) ?? '';
  const items = Object.values(bundle.cards)
    .filter((c) => c.categoryId === catId)
    .sort((a, b) => {
      const A = when(a), B = when(b);
      return A && B ? A.localeCompare(B, 'ko', { numeric: true }) : A ? -1 : B ? 1 : a.createdAt.localeCompare(b.createdAt);
    });
  return (
    <div className="timeline">
      <div className="view-bar floating">
        <select className="bare" value={catId} onChange={(e) => setCatId(e.target.value)}>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <span className="hint">'언제'·'날짜'·'연도' 속성 순서, 없으면 만든 순서</span>
      </div>
      <div className="tl-track">
        {items.map((c) => (
          <div key={c.id} className="tl-item" onClick={() => focusCard(c.id)}>
            <div className="tl-when">{when(c)}</div>
            <div className="tl-dot" />
            <div className="tl-card" style={{ background: colorOf(bundle, c), color: textColorFor(colorOf(bundle, c)) }}>
              <span className="mono small">{c.index}</span>
              {c.title && <b>{c.title}</b>}
              {c.body && <p>{plainText(c.body).slice(0, 90)}</p>}
            </div>
          </div>
        ))}
      </div>
      {!items.length && <div className="empty-center">이 카테고리에 카드가 없습니다.</div>}
    </div>
  );
}

// ---------------- 보드(칸반): 열 = 탭 ----------------
export function BoardView() {
  const bundle = useApp((s) => s.bundle)!;
  const app = useApp.getState();
  const cats = bundle.project.categories.filter((c) => c.id !== AI_CATEGORY_ID);
  const [catId, setCatId] = useState<string>('all');
  const [drag, setDrag] = useState<{ id: string; from: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  return (
    <div className="board">
      <div className="view-bar floating">
        <select className="bare" value={catId} onChange={(e) => setCatId(e.target.value)}>
          <option value="all">모든 카드</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <span className="hint">카드를 다른 열로 끌면 그 탭으로 옮겨집니다</span>
      </div>
      <div className="board-cols">
        {bundle.project.tabs.map((t) => {
          const cards = bundle.canvases[t.id].placements
            .slice()
            .sort((a, b) => a.y - b.y || a.x - b.x)
            .map((p) => bundle.cards[p.cardId])
            .filter((c) => c && c.categoryId !== AI_CATEGORY_ID && (catId === 'all' || c.categoryId === catId));
          return (
            <div
              key={t.id}
              className={`board-col ${over === t.id ? 'over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(t.id); }}
              onDragLeave={() => setOver(null)}
              onDrop={() => {
                setOver(null);
                if (!drag || drag.from === t.id) return;
                const n = bundle.canvases[t.id].placements.length;
                app.placeCard(drag.id, t.id, (n % 4) * 290, Math.floor(n / 4) * 220);
                app.removeFromTab(drag.id, drag.from);
                setDrag(null);
              }}
            >
              <div className="board-col-head">
                <span>{t.name}</span>
                <span className="count">{cards.length}</span>
              </div>
              {cards.map((c) => (
                <div key={c.id} className="board-card" draggable onDragStart={() => setDrag({ id: c.id, from: t.id })} onClick={() => app.focusCard(c.id)}
                  style={{ background: colorOf(bundle, c), color: textColorFor(colorOf(bundle, c)) }}>
                  <span className="mono small">{c.index}</span>
                  {c.title && <b>{c.title}</b>}
                  {c.body && <p>{plainText(c.body).slice(0, 70)}</p>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------- 복습 (공부·연구 전용) ----------------
const BOX_DAYS = [0, 1, 3, 7, 14, 30];

export function FlashcardView() {
  const bundle = useApp((s) => s.bundle)!;
  const updateCard = useApp((s) => s.updateCard);
  const cats = bundle.project.categories.filter((c) => c.id !== AI_CATEGORY_ID);
  const defaults = cats.filter((c) => ['CO', 'QS', 'DF'].includes(c.prefix)).map((c) => c.id);
  const [catIds, setCatIds] = useState<string[]>(defaults.length ? defaults : [cats[0].id]);
  const [flipped, setFlipped] = useState(false);
  const nowIso = new Date().toISOString();
  const due = Object.values(bundle.cards)
    .filter((c) => catIds.includes(c.categoryId) && (c.title || c.body) && (!c.review || c.review.due <= nowIso))
    .sort((a, b) => (a.review?.due ?? '').localeCompare(b.review?.due ?? ''));
  const card = due[0];
  const nextBox = Math.min(BOX_DAYS.length - 1, (card?.review?.box ?? 0) + 1);

  const grade = (ok: boolean) => {
    const box = ok ? nextBox : 0;
    const next = new Date(Date.now() + BOX_DAYS[box] * 86400000);
    if (!ok) next.setMinutes(next.getMinutes() + 1);
    updateCard(card.id, { review: { box, due: next.toISOString() } });
    setFlipped(false);
  };

  const back = [...Object.entries(card?.fields ?? {}).filter(([, v]) => v.trim()).map(([k, v]) => `**${k}** ${v}`), card?.body ?? ''].join('\n\n');

  return (
    <div className="flash">
      <div className="view-bar floating">
        {cats.map((c) => (
          <button key={c.id} className={`chip ${catIds.includes(c.id) ? 'on' : ''}`}
            onClick={() => setCatIds((ids) => (ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id]))}>
            {c.name}
          </button>
        ))}
        <span className="hint">오늘 {due.length}장</span>
      </div>
      {card ? (
        <>
          <div className={`flash-card ${flipped ? 'back' : ''}`} onClick={() => setFlipped((f) => !f)}
            style={{ background: colorOf(bundle, card), color: textColorFor(colorOf(bundle, card)) }}>
            <span className="mono small">{card.index}</span>
            {!flipped ? (
              <div className="flash-front">{card.title || plainText(card.body).slice(0, 60)}</div>
            ) : (
              <div className="md" dangerouslySetInnerHTML={{ __html: markdownToHtml(back, { rich: true }) }} />
            )}
          </div>
          <div className="flash-actions">
            {flipped ? (
              <>
                <button className="btn" onClick={() => grade(false)}>다시</button>
                <button className="btn primary" onClick={() => grade(true)}>알았음 · {BOX_DAYS[nextBox]}일 뒤</button>
              </>
            ) : (
              <span className="hint">카드를 눌러 뒤집기</span>
            )}
          </div>
        </>
      ) : (
        <div className="empty-center">오늘 복습할 카드가 없습니다.</div>
      )}
    </div>
  );
}
