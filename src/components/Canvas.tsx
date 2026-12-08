// 무한 캔버스. Figma처럼: 아래 도구 막대에서 카드 종류를 골라 놓거나, 빈 곳을 더블클릭해 종류를 고른다.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ReactFlow,
  MiniMap,
  ConnectionMode,
  NodeResizer,
  SelectionMode,
  applyNodeChanges,
  useReactFlow,
  useStore as useFlowStore,
  type Node,
  type NodeChange,
  type EdgeChange,
  type Connection,
  type FinalConnectionState,
  type NodeProps,
} from '@xyflow/react';
import { useShallow } from 'zustand/react/shallow';
import { useApp, categoryOf, CARD_W } from '../store';
import { getTheme } from '../data/themes';
import ThemeBackground from './ThemeBackground';
import { AI_CATEGORY_ID } from '../data/projectTypes';
import CardNode, { type CardNodeType } from './CardNode';
import ThemedEdge, { type ThemedEdgeType } from './ThemedEdge';
import Icon from './Icon';
import { askClaude } from '../claude/claude';
import { askConfirm } from './dialogStore';
import { openImport } from '../import/openImport';
import { openLinkFinder } from '../claude/openLinkFinder';
import { openShortcut, createShortcutCard } from '../lib/shortcut';
import ShortcutDialog from './ShortcutDialog';
import { isApp, invoke } from '../platform';
import { PASTELS } from '../lib/color';

type GroupNodeType = Node<{ groupId: string; title: string; color: string }, 'group'>;
type AnyNode = CardNodeType | GroupNodeType;

function GroupNode({ data, selected, width, height }: NodeProps<GroupNodeType>) {
  const tabId = useApp((s) => s.activeTabId)!;
  const updateGroup = useApp((s) => s.updateGroup);
  return (
    <div className={`group-box ${selected ? 'selected' : ''}`} style={{ width, height, ['--g' as string]: data.color }}>
      <NodeResizer
        isVisible={selected}
        minWidth={200}
        minHeight={140}
        lineClassName="group-resize-line"
        handleClassName="group-resize-handle"
        onResizeEnd={(_, p) => updateGroup(tabId, data.groupId, { x: p.x, y: p.y, w: p.width, h: p.height })}
      />
      <input className="group-title nodrag" value={data.title} placeholder="묶음 이름" onChange={(e) => updateGroup(tabId, data.groupId, { title: e.target.value })} />
    </div>
  );
}

/** 확대·이동에 맞춰 같이 움직이는 바탕 무늬 */
function CanvasBackground() {
  const themeId = useApp((s) => s.settings.themeId);
  const [x, y, zoom] = useFlowStore((s) => s.transform);
  return <ThemeBackground theme={getTheme(themeId)} x={x} y={y} zoom={zoom} />;
}

function ZoomControls() {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const zoom = useFlowStore((s) => s.transform[2]);
  return (
    <div className="zoom-ctl floating">
      <button onClick={() => zoomOut({ duration: 150 })} title="축소 (⌘−)">−</button>
      <button className="zoom-val" onClick={() => fitView({ duration: 300, padding: 0.2 })} title="전체 보기 (⇧1)">
        {Math.round(zoom * 100)}%
      </button>
      <button onClick={() => zoomIn({ duration: 150 })} title="확대 (⌘+)">+</button>
    </div>
  );
}

/** 빈 곳 더블클릭 → 카드 종류 고르기 */
function InsertMenu({ at, onPick, onClose }: { at: { x: number; y: number }; onPick: (catId: string) => void; onClose: () => void }) {
  const cats = useApp(useShallow((s) => s.bundle!.project.categories.filter((c) => c.id !== AI_CATEGORY_ID)));
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const list = cats.filter((c) => !q || c.name.includes(q) || c.prefix.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="menu-scrim" onMouseDown={onClose} />
      <div className="menu insert-menu" style={{ left: at.x, top: at.y }}>
        <input
          autoFocus
          className="menu-search"
          placeholder="카드 종류"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setI(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setI((v) => Math.min(list.length - 1, v + 1));
            else if (e.key === 'ArrowUp') setI((v) => Math.max(0, v - 1));
            else if (e.key === 'Enter' && list[i]) onPick(list[i].id);
            else if (e.key === 'Escape') onClose();
            else if (!q && /^[1-9]$/.test(e.key) && list[Number(e.key) - 1]) onPick(list[Number(e.key) - 1].id);
            else return;
            e.preventDefault();
            // 캔버스 단축키(숫자 = 카드 종류 도구)까지 같이 눌리지 않게 여기서 멈춘다
            e.stopPropagation();
          }}
        />
        {list.map((c, n) => (
          <button key={c.id} className={`menu-item ${n === i ? 'on' : ''}`} onMouseEnter={() => setI(n)} onClick={() => onPick(c.id)}>
            <span className="swatch-sm" style={{ background: c.color }} />
            <span className="menu-label">{c.name}</span>
            <span className="kbd">{n < 9 ? n + 1 : ''}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** 아래 도구 막대: 선택 · 손 · 카드 종류들 · 묶음 상자 */
function Toolbar({ onAddGroup, onShortcut }: { onAddGroup: () => void; onShortcut: () => void }) {
  const cats = useApp(useShallow((s) => s.bundle!.project.categories.filter((c) => c.id !== AI_CATEGORY_ID)));
  const tool = useApp((s) => s.tool);
  const setTool = useApp((s) => s.setTool);
  const [more, setMore] = useState(false);
  const shown = cats.slice(0, 6);
  const rest = cats.slice(6);
  return (
    <div className="toolbar floating">
      <button className={`tb ${tool.kind === 'select' ? 'on' : ''}`} onClick={() => setTool({ kind: 'select' })} title="선택 (V)">
        <Icon name="cursor" />
      </button>
      <button className={`tb ${tool.kind === 'hand' ? 'on' : ''}`} onClick={() => setTool({ kind: 'hand' })} title="화면 이동 (H, 또는 스페이스 누른 채 끌기)">
        <Icon name="hand" />
      </button>
      <span className="tb-sep" />
      {shown.map((c, n) => (
        <button
          key={c.id}
          className={`tb tb-cat ${tool.kind === 'place' && tool.categoryId === c.id ? 'on' : ''}`}
          onClick={() => setTool({ kind: 'place', categoryId: c.id })}
          draggable
          onDragStart={(e) => e.dataTransfer.setData('application/cardboard-category', c.id)}
          title={`${c.name} 카드 (${n + 1}) — 누른 뒤 캔버스를 클릭하거나, 끌어다 놓기`}
        >
          <span className="tb-chip" style={{ background: c.color }} />
          <span>{c.name}</span>
        </button>
      ))}
      {rest.length > 0 && (
        <div className="tb-more">
          <button className="tb" onClick={() => setMore((v) => !v)} title="다른 카드 종류">
            <Icon name="more" />
          </button>
          {more && (
            <div className="menu up">
              {rest.map((c) => (
                <button
                  key={c.id}
                  className="menu-item"
                  onClick={() => {
                    setTool({ kind: 'place', categoryId: c.id });
                    setMore(false);
                  }}
                >
                  <span className="swatch-sm" style={{ background: c.color }} />
                  <span className="menu-label">{c.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <span className="tb-sep" />
      <button className="tb" onClick={onAddGroup} title="묶음 상자 (F)">
        <Icon name="frame" />
      </button>
      <button className="tb" onClick={onShortcut} title="바로가기 (링크·파일) — 주소를 ⌘V로 붙여넣어도 됩니다">
        <Icon name="link" />
      </button>
    </div>
  );
}

const nodeTypes = { card: CardNode, group: GroupNode };
const edgeTypes = { themed: ThemedEdge };

const isTyping = () => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
};

type Ctx = { x: number; y: number; flow: { x: number; y: number }; kind: 'cards' | 'pane' | 'edge'; ids?: string[]; id?: string } | null;

/** 오른쪽 클릭 메뉴: 카드(여러 장이면 모두에 적용) · 빈 곳 · 선 */
function ContextMenu({ ctx, onClose, onInsert, onShortcut, onSelectAll }: { ctx: NonNullable<Ctx>; onSelectAll: (what: 'all' | 'cards' | 'edges') => void; onClose: () => void; onInsert: (flow: { x: number; y: number }, screen: { x: number; y: number }) => void; onShortcut: (flow: { x: number; y: number }) => void }) {
  const app = useApp.getState();
  const bundle = useApp((s) => s.bundle)!;
  const tabId = useApp((s) => s.activeTabId)!;
  const cards = (ctx.kind === 'cards' ? (ctx.ids ?? []) : []).map((id) => bundle.cards[id]).filter(Boolean);
  const one = cards.length === 1 ? cards[0] : null;
  const ids = cards.map((c) => c.id);
  const item = (icon: Parameters<typeof Icon>[0]['name'], label: string, fn: () => void, extra = '', kbd?: string, hint?: string) => (
    <button
      className={`menu-item ${extra}`}
      title={hint}
      onClick={() => {
        onClose();
        fn();
      }}
    >
      <Icon name={icon} size={14} />
      <span className="menu-label">{label}</span>
      {kbd && <span className="kbd">{kbd}</span>}
    </button>
  );
  return createPortal(
    <>
      <div className="menu-scrim fixed" onMouseDown={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())} />
      <div className="menu ctx-menu" style={{ position: 'fixed', left: ctx.x, top: ctx.y }}>
        {cards.length > 0 && (
          <>
            {cards.length > 1 && <div className="menu-label-row">카드 {cards.length}장</div>}
            {one?.shortcut && item('link', '바로가기 열기', () => openShortcut(one.shortcut!))}
            {one && item('edit', '바로 쓰기', () => app.setEditing(one.id), '', '더블클릭')}
            {cards.some((c) => c.author === 'user') &&
              item('sparkle', cards.length > 1 ? 'Claude에게 함께 보내기' : 'Claude에게 보내기', () => askClaude(cards.filter((c) => c.author === 'user').map((c) => c.id)))}
            {cards.length > 1 && item('link', '연결 찾기', () => openLinkFinder(ids))}
            <div className="ctx-colors">
              {PASTELS.slice(0, 10).map((c) => (
                <button
                  key={c}
                  className="swatch"
                  style={{ background: c }}
                  title="색"
                  onClick={() => {
                    for (const id of ids) app.updateCard(id, { color: c });
                    onClose();
                  }}
                />
              ))}
            </div>
            <div className="menu-sep" />
            {item('copy', '복제', () => ids.forEach((id) => app.duplicateCard(id)))}
            {item('layers', '캔버스에서 치우기', () => ids.forEach((id) => app.removeFromTab(id, tabId)), '', '⌫', '이 탭의 캔버스에서만 없애고, 카드는 왼쪽 목록에 남깁니다')}
            {item(
              'trash',
              cards.length > 1 ? `카드 ${cards.length}장 삭제` : '삭제',
              async () => {
                const ok = await askConfirm(cards.length > 1 ? `카드 ${cards.length}장을 삭제할까요?` : `${one!.index} 카드를 삭제할까요?`, {
                  message: '모든 탭에서 삭제됩니다. ⌘Z로 되돌리기',
                  okLabel: '삭제',
                  danger: true,
                });
                if (ok) ids.forEach((id) => app.deleteCard(id));
              },
              'danger',
            )}
          </>
        )}
        {ctx.kind === 'pane' && (
          <>
            {item('plus', '카드 추가', () => onInsert(ctx.flow, { x: ctx.x, y: ctx.y }), '', '더블클릭')}
            {item('frame', '묶음 상자 추가', () => app.addGroup(tabId, { title: '', x: ctx.flow.x, y: ctx.flow.y, w: 640, h: 420, color: '#DDD7F4' }), '', 'F')}
            {item('link', '바로가기 추가', () => onShortcut(ctx.flow))}
            {item('upload', '자료 불러오기', () => openImport())}
            <div className="menu-sep" />
            {item('check', '모두 선택', () => onSelectAll('all'), '', '⌘A')}
            {item('layers', '모든 카드 선택', () => onSelectAll('cards'))}
            {item('link', '모든 연결선 선택', () => onSelectAll('edges'))}
          </>
        )}
        {ctx.kind === 'edge' && ctx.id && (
          <>
            {item('edit', '선 모양', () => app.selectEdge(ctx.id!))}
            {item('trash', '선 삭제', () => app.removeEdge(tabId, ctx.id!), 'danger', '⌫')}
          </>
        )}
      </div>
    </>,
    document.body,
  );
}

// ReactFlow에 넘기는 설정 값은 매번 새로 만들면 내부 상태가 계속 다시 맞춰지며 무한 갱신이 생기므로 밖에 고정해 둔다.
const DELETE_KEYS = ['Backspace', 'Delete'];
const MULTI_KEYS = ['Shift', 'Meta'];
// 가운데 버튼으로 화면 이동(오른쪽 버튼은 메뉴)
const PAN_BUTTONS = [1];
const FIT_OPTIONS = { padding: 0.25, maxZoom: 1 };
const PRO_OPTIONS = { hideAttribution: true };

export default function Canvas() {
  const bundle = useApp((s) => s.bundle)!;
  const tabId = useApp((s) => s.activeTabId)!;
  const selectedId = useApp((s) => s.selectedId);
  const selectedEdgeId = useApp((s) => s.selectedEdgeId);
  const multiEdges = useApp((s) => s.multiEdges);
  const focus = useApp((s) => s.focus);
  const tool = useApp((s) => s.tool);
  const theme = useApp((s) => getTheme(s.settings.themeId));
  // 동작(함수)만 쓰므로 처음 한 번 잡아 둔다. getState()는 상태가 바뀔 때마다 새 객체라, 의존 목록에 넣으면 무한 갱신이 생긴다.
  const app = useMemo(() => useApp.getState(), []);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const canvas = bundle.canvases[tabId];
  const tabInfo = bundle.project.tabs.find((t) => t.id === tabId);
  const [nodes, setNodes] = useState<AnyNode[]>([]);
  const [ctx, setCtx] = useState<Ctx>(null);
  const [menu, setMenu] = useState<{ screen: { x: number; y: number }; flow: { x: number; y: number }; from?: string } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const dragGroup = useRef<{ id: string; x: number; y: number; members: { id: string; x: number; y: number }[] } | null>(null);

  // 저장된 배치 → 화면용 노드. 크기 측정값·선택 상태는 이전 노드에서 이어받는다.
  useEffect(() => {
    // 선택 상태는 언제나 앱 상태를 기준으로 한다(예전 노드의 선택값을 이어받으면 선택이 되살아나 무한 갱신이 생김).
    const st = useApp.getState();
    const isSelected = (id: string) => id === st.selectedId || (st.multiSelected.length > 1 && st.multiSelected.includes(id));
    setNodes((prev) => {
      const old = new Map(prev.map((n) => [n.id, n]));
      const groups: GroupNodeType[] = (canvas.groups ?? []).map((g) => ({
        ...(old.get(g.id) as GroupNodeType | undefined),
        id: g.id,
        type: 'group',
        position: old.get(g.id)?.dragging ? old.get(g.id)!.position : { x: g.x, y: g.y },
        width: g.w,
        height: g.h,
        zIndex: -1,
        data: { groupId: g.id, title: g.title, color: g.color },
      }));
      const cards: CardNodeType[] = canvas.placements
        .filter((p) => bundle.cards[p.cardId])
        .map((p) => {
          const o = old.get(p.cardId) as CardNodeType | undefined;
          return {
            ...o,
            id: p.cardId,
            type: 'card',
            position: o?.dragging || o?.resizing ? o.position : { x: p.x, y: p.y },
            // 너비는 사용자가 정한 값(없으면 기본), 높이는 내용에 맞춰 자동(사용자가 정한 높이는 최소 높이로만 쓴다)
            width: o?.resizing ? o.width : (p.w ?? CARD_W),
            height: o?.resizing ? o.height : undefined,
            data: { cardId: p.cardId, h: p.h },
            selected: isSelected(p.cardId),
          };
        });
      return [...groups, ...cards];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas, bundle.cards]);

  // 다른 곳(사이드바·새 카드)에서 선택이 바뀌면 캔버스 선택도 맞춘다
  useEffect(() => {
    setNodes((ns) => ns.map((n) => (n.type === 'card' && (n.id === selectedId) !== !!n.selected ? { ...n, selected: n.id === selectedId } : n)));
  }, [selectedId]);

  const placed = useMemo(() => new Set(canvas.placements.map((p) => p.cardId)), [canvas.placements]);
  const edges: ThemedEdgeType[] = useMemo(
    () =>
      // 캔버스에서 치운 카드에 걸린 선은 숨겨 둔다(지우지 않음 — 카드를 다시 놓으면 그대로 보임)
      canvas.edges
        .filter((e) => placed.has(e.source) && placed.has(e.target))
        .map((e) => ({
          id: e.id, source: e.source, target: e.target, type: 'themed', selected: e.id === selectedEdgeId || multiEdges.includes(e.id), data: { kind: e.kind, look: e.look, ends: e.ends, bend: e.bend },
        })),
    [canvas.edges, selectedEdgeId, multiEdges, placed],
  );

  useEffect(() => {
    if (focus) setTimeout(() => fitView({ nodes: [{ id: focus.cardId }], duration: 450, maxZoom: 1.1 }), 60);
  }, [focus, fitView]);

  const placeNew = useCallback(
    (categoryId: string, flow: { x: number; y: number }) => {
      const id = app.createCard({ categoryId, x: flow.x - CARD_W / 2, y: flow.y - 24 });
      app.setEditing(id);
      app.setTool({ kind: 'select' });
      return id;
    },
    [app],
  );

  const addGroup = useCallback(() => {
    const r = wrapRef.current!.getBoundingClientRect();
    const c = screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    app.addGroup(tabId, { title: '', x: c.x - 320, y: c.y - 210, w: 640, h: 420, color: '#DDD7F4' });
  }, [app, tabId, screenToFlowPosition]);

  // 스페이스바를 누르고 있는 동안만 손 도구(화면 이동).
  // 직접 처리하는 이유: 브라우저 기본 동작대로 두면 스페이스 자동 반복이 마지막으로 누른 버튼을 계속 "클릭"해서
  // 도구가 바뀌었다 돌아오기를 반복하며 커서가 깜빡였다. 여기서 기본 동작을 막고 한 번만 켜고 끈다.
  const [spaceHeld, setSpaceHeld] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || isTyping()) return;
      e.preventDefault();
      if (!e.repeat) setSpaceHeld(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    const blur = () => setSpaceHeld(false);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', blur);

    // 맥 앱: 글 쓰는 칸이 아닐 때는 스페이스 누름을 앱(Rust)이 먼저 받아 "space-down" 신호로 보내 준다
    // (웹 화면이 키 입력을 받으면 맥이 커서를 숨기기 때문). 포커스가 바뀔 때마다 지금 가로채도 되는지 알려 준다.
    let unlisten: (() => void) | null = null;
    // 대화상자·메뉴 안에서는 스페이스가 버튼 누르기 등에 쓰이므로 가로채지 않는다
    const canPan = () => !isTyping() && !(document.activeElement as HTMLElement | null)?.closest?.('.modal, .menu, .select-list');
    const sync = () => invoke('set_space_pan', { on: canPan() }).catch(() => {});
    const onFocusOut = () => setTimeout(sync, 0);
    if (isApp()) {
      sync();
      window.addEventListener('focusin', sync);
      window.addEventListener('focusout', onFocusOut);
      import('@tauri-apps/api/event').then(({ listen }) =>
        listen('space-down', () => canPan() && setSpaceHeld(true)).then((u) => (unlisten = u)),
      );
    }
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', blur);
      if (isApp()) {
        window.removeEventListener('focusin', sync);
        window.removeEventListener('focusout', onFocusOut);
        invoke('set_space_pan', { on: false }).catch(() => {});
        unlisten?.();
      }
    };
  }, []);

  // 모두 선택: all = 카드+선, cards = 카드만, edges = 선만 (지금 캔버스에 보이는 것)
  const edgesRef = useRef(edges);
  edgesRef.current = edges;
  const selectAll = useCallback(
    (what: 'all' | 'cards' | 'edges') => {
      const withCards = what !== 'edges';
      const next = nodesRef.current.map((n) => ({ ...n, selected: withCards && n.type === 'card' }));
      nodesRef.current = next;
      setNodes(next);
      const cardIds = next.filter((n) => n.selected).map((n) => n.id);
      const edgeIds = what === 'cards' ? [] : edgesRef.current.map((e) => e.id);
      app.setEditing(null);
      app.select(cardIds.length === 1 ? cardIds[0] : null);
      app.selectEdge(null);
      app.setMultiSelected(cardIds);
      if (!cardIds.length && edgeIds.length === 1) app.selectEdge(edgeIds[0]);
      else app.setMultiEdges(edgeIds);
    },
    [app],
  );
  useEffect(() => {
    const onAll = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.code !== 'KeyA') return;
      if (isTyping() || document.querySelector('.modal-bg')) return;
      e.preventDefault();
      selectAll('all');
    };
    window.addEventListener('keydown', onAll);
    return () => window.removeEventListener('keydown', onAll);
  }, [selectAll]);

  // 단축키: V 선택, H 손, F 묶음, 1~9 카드 종류, Esc 취소
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping() || e.metaKey || e.ctrlKey || e.altKey) return;
      const cats = bundle.project.categories.filter((c) => c.id !== AI_CATEGORY_ID);
      const k = e.key.toLowerCase();
      if (k === 'v') app.setTool({ kind: 'select' });
      else if (k === 'h') app.setTool({ kind: 'hand' });
      else if (k === 'f') addGroup();
      else if (k === 'escape') {
        app.setTool({ kind: 'select' });
        setMenu(null);
      } else if (/^[1-9]$/.test(k) && cats[Number(k) - 1]) app.setTool({ kind: 'place', categoryId: cats[Number(k) - 1].id });
      else if (e.key === '!' || (e.shiftKey && k === '1')) fitView({ duration: 300, padding: 0.2 });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [app, bundle.project.categories, addGroup, fitView]);

  // 사용자가 직접 클릭·드래그로 바꾼 것만 여기로 들어온다. 선택도 여기서만 앱 상태로 올려 보낸다
  // (화면 → 앱, 앱 → 화면 양쪽에서 서로 맞추면 핑퐁처럼 무한 갱신이 생기기 때문).
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const onNodesChange = useCallback(
    (changes: NodeChange<AnyNode>[]) => {
      let next = applyNodeChanges(changes, nodesRef.current);
      const g = dragGroup.current;
      if (g) {
        const gn = next.find((n) => n.id === g.id);
        if (gn) {
          const dx = gn.position.x - g.x;
          const dy = gn.position.y - g.y;
          const pos = new Map(g.members.map((m) => [m.id, { x: m.x + dx, y: m.y + dy }]));
          next = next.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id)! } : n));
        }
      }
      nodesRef.current = next;
      setNodes(next);
      if (changes.some((c) => c.type === 'select')) {
        const ids = next.filter((n) => n.type === 'card' && n.selected).map((n) => n.id);
        app.setMultiSelected(ids);
        if (ids.length === 1) app.select(ids[0]);
        else if (ids.length === 0 && !useApp.getState().editingId) app.select(null);
      }
      for (const c of changes) {
        if (c.type === 'remove') {
          if (canvas.groups?.some((x) => x.id === c.id)) app.removeGroup(tabId, c.id);
          else app.removeFromTab(c.id, tabId);
        }
      }
    },
    [canvas.groups, tabId, app],
  );

  const onNodeDragStart = useCallback(
    (_: unknown, node: AnyNode) => {
      if (node.type !== 'group') return;
      const g = canvas.groups?.find((x) => x.id === node.id);
      if (!g) return;
      const members = canvas.placements
        .filter((p) => p.x >= g.x - 10 && p.y >= g.y - 10 && p.x + (p.w ?? CARD_W) <= g.x + g.w + 20 && p.y <= g.y + g.h)
        .map((p) => ({ id: p.cardId, x: p.x, y: p.y }));
      dragGroup.current = { id: g.id, x: g.x, y: g.y, members };
    },
    [canvas],
  );

  const onNodeDragStop = useCallback(
    (_: unknown, node: AnyNode, dragged: AnyNode[]) => {
      const g = dragGroup.current;
      if (g && node.type === 'group') {
        const dx = node.position.x - g.x;
        const dy = node.position.y - g.y;
        app.updateGroup(tabId, g.id, { x: node.position.x, y: node.position.y });
        app.moveMany(tabId, g.members.map((m) => ({ id: m.id, x: m.x + dx, y: m.y + dy })));
        dragGroup.current = null;
        return;
      }
      app.moveMany(tabId, dragged.filter((n) => n.type === 'card').map((n) => ({ id: n.id, x: n.position.x, y: n.position.y })));
      for (const n of dragged) if (n.type === 'group') app.updateGroup(tabId, n.id, { x: n.position.x, y: n.position.y });
    },
    [tabId, app],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange<ThemedEdgeType>[]) => {
      for (const c of changes) {
        if (c.type === 'select') {
          const st = useApp.getState();
          if (c.selected) app.selectEdge(c.id);
          else if (st.selectedEdgeId === c.id) app.selectEdge(null);
          else if (st.multiEdges.includes(c.id)) app.setMultiEdges(st.multiEdges.filter((x) => x !== c.id));
        }
        if (c.type === 'remove') app.removeEdge(tabId, c.id);
      }
    },
    [tabId, app],
  );

  const onConnect = useCallback((c: Connection) => app.addEdge(tabId, c.source, c.target, 'link'), [tabId, app]);

  // 연결점에서 선을 끌어 빈 곳에 놓으면 → 그 자리에 새 카드를 만들 종류 메뉴를 띄운다.
  // 카드 몸통 위에 놓으면(연결점이 아니어도) 그 카드와 바로 잇는다.
  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid || !state.fromNode) return;
      const pt = 'changedTouches' in event ? event.changedTouches[0] : event;
      const from = state.fromNode.id;
      const hit = document.elementFromPoint(pt.clientX, pt.clientY)?.closest('.react-flow__node-card') as HTMLElement | null;
      const hitId = hit?.dataset.id;
      if (hitId && hitId !== from) {
        app.addEdge(tabId, from, hitId, 'link');
        return;
      }
      if (hit) return;
      const r = wrapRef.current!.getBoundingClientRect();
      setMenu({
        screen: { x: Math.min(pt.clientX - r.left, r.width - 230), y: Math.min(pt.clientY - r.top, r.height - 320) },
        flow: screenToFlowPosition({ x: pt.clientX, y: pt.clientY }),
        from,
      });
    },
    [app, tabId, screenToFlowPosition],
  );

  const openCtx = (e: React.MouseEvent | MouseEvent, kind: 'card' | 'pane' | 'edge', id?: string, many?: string[]) => {
    e.preventDefault();
    // 메뉴는 화면 맨 위층에 띄우므로 화면 좌표 그대로, 화면 밖으로 나가지 않게만 조정
    const h = kind === 'card' ? 320 : kind === 'pane' ? 270 : 110;
    const pos = {
      x: Math.min(e.clientX, window.innerWidth - 236),
      y: e.clientY + h > window.innerHeight ? Math.max(8, e.clientY - h) : e.clientY,
      flow: screenToFlowPosition({ x: e.clientX, y: e.clientY }),
    };
    if (kind === 'card') {
      // 이미 여러 장 골라 둔 카드 중 하나를 누르면 → 고른 카드 모두에 적용. 아니면 그 카드 하나만 고른다.
      const selected = nodesRef.current.filter((n) => n.type === 'card' && n.selected).map((n) => n.id);
      const ids = many ?? (id && selected.includes(id) && selected.length > 1 ? selected : id ? [id] : []);
      if (ids.length === 1) {
        app.setMultiSelected(ids);
        app.select(ids[0]);
      }
      setCtx({ ...pos, kind: 'cards', ids });
      return;
    }
    setCtx({ ...pos, kind, id });
  };

  const onPaneClick = (e: React.MouseEvent) => {
    if (tool.kind === 'place') placeNew(tool.categoryId, screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    else app.setEditing(null);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).classList.contains('react-flow__pane')) return;
    const r = wrapRef.current!.getBoundingClientRect();
    const sx = Math.min(e.clientX - r.left, r.width - 230);
    const sy = Math.min(e.clientY - r.top, r.height - 320);
    setMenu({ screen: { x: sx, y: sy }, flow: screenToFlowPosition({ x: e.clientX, y: e.clientY }) });
  };

  // 사이드바 색인의 카드 → 이 탭에도 배치 / 도구 막대의 카드 종류 → 새 카드
  const [shortcutAt, setShortcutAt] = useState<{ x: number; y: number } | null>(null);
  const centerFlow = useCallback(() => {
    const r = wrapRef.current!.getBoundingClientRect();
    return screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }, [screenToFlowPosition]);

  // 캔버스에서 링크 주소를 ⌘V → 바로가기 카드
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping() || document.querySelector('.modal-bg')) return;
      const text = e.clipboardData?.getData('text/plain').trim() ?? '';
      if (!/^https?:\/\/\S+$/i.test(text)) return;
      e.preventDefault();
      const c = centerFlow();
      createShortcutCard({ kind: 'url', target: text }, c.x, c.y);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [centerFlow]);

  const onDrop = (e: React.DragEvent) => {
    const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    // 파일을 끌어다 놓으면 자료 불러오기
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      e.preventDefault();
      openImport(dropped);
      return;
    }
    // 브라우저에서 링크를 끌어다 놓으면 바로가기 카드
    const link = e.dataTransfer.getData('text/uri-list').split('\n').find((l) => /^https?:\/\//i.test(l.trim()));
    if (link && !e.dataTransfer.getData('application/cardboard-card')) {
      e.preventDefault();
      createShortcutCard({ kind: 'url', target: link.trim() }, flow.x, flow.y);
      return;
    }
    const cardId = e.dataTransfer.getData('application/cardboard-card');
    const catId = e.dataTransfer.getData('application/cardboard-category');
    if (cardId) app.placeCard(cardId, tabId, flow.x - CARD_W / 2, flow.y - 20);
    else if (catId) placeNew(catId, flow);
    else return;
    e.preventDefault();
  };

  const miniColor = (n: AnyNode) => {
    if (n.type === 'group') return 'transparent';
    const c = bundle.cards[n.id];
    return c ? (c.color ?? categoryOf(bundle, c).color) : '#ccc';
  };

  const hand = tool.kind === 'hand' || spaceHeld;
  const lineStyle = useMemo(() => ({ stroke: theme.ui.accent, strokeWidth: 1.5 }), [theme.ui.accent]);
  return (
    <div
      ref={wrapRef}
      className={`canvas tool-${spaceHeld ? 'hand' : tool.kind}`}
      onDoubleClick={onDoubleClick}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <ReactFlow<AnyNode, ThemedEdgeType>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectEnd={onConnectEnd}
        // ⌫로 카드를 치울 때 그 카드에 걸린 선까지 지우지 않는다(직접 고른 선만 지움)
        onBeforeDelete={async ({ nodes: ns, edges: es }) => ({ nodes: ns, edges: es.filter((e) => e.selected) })}
        onNodeContextMenu={(e, n) => n.type === 'card' && openCtx(e, 'card', n.id)}
        onSelectionContextMenu={(e, ns) => openCtx(e, 'card', undefined, ns.filter((n) => n.type === 'card').map((n) => n.id))}
        onPaneContextMenu={(e) => openCtx(e, 'pane')}
        onEdgeContextMenu={(e, ed) => openCtx(e, 'edge', ed.id)}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onNodeDragStop}
        onPaneClick={onPaneClick}
        connectionMode={ConnectionMode.Loose}
        panActivationKeyCode={null}
        connectionRadius={28}
        zoomOnDoubleClick={false}
        minZoom={0.08}
        maxZoom={3}
        deleteKeyCode={DELETE_KEYS}
        multiSelectionKeyCode={MULTI_KEYS}
        selectionOnDrag={!hand}
        selectionMode={SelectionMode.Partial}
        panOnDrag={hand ? true : PAN_BUTTONS}
        panOnScroll
        nodesDraggable={!hand}
        elementsSelectable={!hand}
        fitView
        fitViewOptions={FIT_OPTIONS}
        proOptions={PRO_OPTIONS}
        connectionLineStyle={lineStyle}
      >
        <CanvasBackground />
        <MiniMap
          pannable
          zoomable
          nodeColor={miniColor}
          nodeBorderRadius={3}
          className="minimap floating"
          // 미니맵 바탕은 테마 바탕색, 화면 밖 영역은 살짝 어둡게(밝은 패널 색이 혼자 튀지 않게)
          bgColor={theme.bg.base}
          maskColor={theme.dark ? 'rgba(0,0,0,0.38)' : 'rgba(40,30,20,0.16)'}
          maskStrokeColor={theme.dark ? 'rgba(255,255,255,0.5)' : 'rgba(30,25,20,0.45)'}
          maskStrokeWidth={1.5}
        />
        <ZoomControls />
      </ReactFlow>
      <Toolbar onAddGroup={addGroup} onShortcut={() => setShortcutAt(centerFlow())} />
      {shortcutAt && <ShortcutDialog at={shortcutAt} onClose={() => setShortcutAt(null)} />}
      {ctx && (
        <ContextMenu
          onShortcut={setShortcutAt}
          onSelectAll={selectAll}
          ctx={ctx}
          onClose={() => setCtx(null)}
          onInsert={(flow, screen) => {
            const r = wrapRef.current!.getBoundingClientRect();
            setMenu({ screen: { x: Math.min(screen.x - r.left, r.width - 230), y: Math.min(screen.y - r.top, r.height - 320) }, flow });
          }}
        />
      )}
      {menu && (
        <InsertMenu
          at={menu.screen}
          onClose={() => setMenu(null)}
          onPick={(catId) => {
            const newId = placeNew(catId, menu.flow);
            if (menu.from) app.addEdge(tabId, menu.from, newId, 'link');
            setMenu(null);
          }}
        />
      )}
      {tabInfo?.description && (
        <div className="canvas-tabdesc" title="탭 이름을 더블클릭해서 편집">
          <b>{tabInfo.name}</b>
          {tabInfo.description}
        </div>
      )}
      {canvas.placements.length === 0 && (
        <div className="canvas-empty">
          <p>더블클릭해서 카드 추가</p>
        </div>
      )}
    </div>
  );
}
