// 캔버스 위의 카드 한 장. 더블클릭하면 카드에서 바로 제목·내용을 고칠 수 있다.
import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import { Handle, NodeResizer, Position, useStore as useFlowStore, type NodeProps, type Node } from '@xyflow/react';
import { useApp, categoryOf, tabsOfCard } from '../store';
import { resolveRef } from '../lib/links';
import { openShortcut, shortcutName } from '../lib/shortcut';
import Icon from './Icon';
import type { Card } from '../types';
import { getTheme } from '../data/themes';
import { textColorFor } from '../lib/color';
import { plainText } from '../lib/markdown';
import { HANDLE_RATIOS, hash01 } from '../lib/geometry';

export type CardNodeType = Node<{ cardId: string; h?: number }, 'card'>;

/** 본문 미리보기: [[색인]] 링크를 눌러서 이동할 수 있는 작은 칩으로 보여 준다 */
function BodyPreview({ text, cards, clamp }: { text: string; cards: Record<string, Card>; clamp: boolean }) {
  const parts = text.split(/(\[\[[^\]\n]+\]\])/g);
  return (
    <div className={`card-body ${clamp ? 'clamp' : ''}`}>
      {parts.map((part, i) => {
        const m = part.match(/^\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]$/);
        if (!m) return part;
        const target = resolveRef(m[1], cards);
        const label = m[2] ?? (target ? (target.title ? `${target.index} ${target.title}` : target.index) : m[1]);
        return (
          <span
            key={i}
            className={`wikilink nodrag ${target ? '' : 'broken'}`}
            title={target ? `${target.index}로 이동` : '이 색인의 카드가 없어요'}
            onClick={(e) => {
              if (!target) return;
              e.stopPropagation();
              useApp.getState().focusCard(target.id);
            }}
          >
            {label}
          </span>
        );
      })}
    </div>
  );
}

const zoomedOut = (s: { transform: [number, number, number] }) => s.transform[2] < 0.45;
const SIDES = [
  { pos: Position.Top, axis: 'left' },
  { pos: Position.Right, axis: 'top' },
  { pos: Position.Bottom, axis: 'left' },
  { pos: Position.Left, axis: 'top' },
] as const;

function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = '0px';
  el.style.height = `${el.scrollHeight}px`;
}

function CardNode({ data, selected, height }: NodeProps<CardNodeType>) {
  const id = data.cardId;
  const card = useApp((s) => s.bundle?.cards[id]);
  const bundle = useApp((s) => s.bundle);
  const theme = useApp((s) => getTheme(s.settings.themeId));
  const streaming = useApp((s) => s.streaming[id]);
  const error = useApp((s) => s.errors[id]);
  const activeTab = useApp((s) => s.activeTabId);
  const editing = useApp((s) => s.editingId === id);
  const { updateCard, setEditing, resizeCard } = useApp.getState();
  const far = useFlowStore(zoomedOut);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editing) return;
    // 새로 만든 카드는 크기를 재기 전까지 화면에 숨겨져 있어 바로 포커스가 안 들어간다. 들어갈 때까지 몇 번 다시 시도한다.
    let tries = 0;
    let timer = 0;
    const tryFocus = () => {
      const el = card?.title ? bodyRef.current : titleRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
        if (document.activeElement === el) return;
      }
      if (++tries < 10) timer = window.setTimeout(tryFocus, 30);
    };
    tryFocus();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  useLayoutEffect(() => {
    autosize(titleRef.current);
    autosize(bodyRef.current);
  });

  if (!card || !bundle) return null;

  const cat = categoryOf(bundle, card);
  const bg = card.color ?? cat.color;
  const fg = textColorFor(bg);
  const otherTabs = tabsOfCard(bundle, id).filter((t) => t.id !== activeTab);
  // 값이 있는 속성은 모두 보여 준다(카드는 내용만큼 알아서 길어진다)
  const fields = Object.entries(card.fields).filter(([, v]) => v.trim());
  // 카드마다 다른, 그러나 고정된 기울기 (-tilt ~ +tilt도, 고르게 퍼짐)
  const tilt = theme.card.tilt ? (hash01(id) * 2 - 1) * theme.card.tilt : 0;
  const preview = plainText(card.body).trim();

  const stopEditing = (e: React.FocusEvent) => {
    if (!wrapRef.current?.contains(e.relatedTarget as globalThis.Node | null)) setEditing(null);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      setEditing(null);
    }
  };

  return (
    <div
      ref={wrapRef}
      className={`card ${selected ? 'selected' : ''} ${editing ? 'editing' : ''} ${card.author === 'claude' ? 'by-claude' : ''} ${streaming ? 'streaming' : ''}`}
      style={{ width: '100%', minHeight: height ?? data.h, background: bg, color: fg, rotate: editing || selected ? '0deg' : `${tilt}deg` }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (!streaming) setEditing(id);
      }}
    >
      <NodeResizer
        isVisible={selected && !editing}
        minWidth={180}
        minHeight={56}
        maxWidth={720}
        lineClassName="card-resize-line"
        handleClassName="card-resize-handle"
        onResizeEnd={(_, p) => activeTab && resizeCard(activeTab, id, { x: p.x, y: p.y, w: p.width, h: p.height })}
      />
      {theme.card.deco !== 'none' && <span className={`deco deco-${theme.card.deco}`} />}
      {SIDES.map(({ pos, axis }) =>
        HANDLE_RATIOS.map((r, i) => (
          <Handle key={`${pos}${i}`} id={`${pos}${i}`} type="source" position={pos} className="handle" style={{ [axis]: `${r * 100}%` }} />
        )),
      )}

      <div className="card-head">
        <span className="card-index">{card.index}</span>
        <span className="card-cat">{card.author === 'claude' ? 'Claude' : cat.name}</span>
        {card.sendToClaude && card.author === 'user' && <span className="card-flag" title="Claude에게 보내는 카드" />}
      </div>

      {editing ? (
        <>
          <textarea
            ref={titleRef}
            className="card-title-input nodrag nowheel"
            rows={1}
            placeholder="제목"
            value={card.title}
            onChange={(e) => updateCard(id, { title: e.target.value.replace(/\n/g, ' ') })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
                e.preventDefault();
                bodyRef.current?.focus();
              } else onKey(e);
            }}
            onBlur={stopEditing}
          />
          <textarea
            ref={bodyRef}
            className="card-body-input nodrag nowheel"
            placeholder="내용"
            value={card.body}
            onChange={(e) => updateCard(id, { body: e.target.value })}
            onKeyDown={onKey}
            onBlur={stopEditing}
          />
        </>
      ) : (
        <>
          {card.title.trim() && <div className="card-title">{card.title}</div>}
          {!far && (
            <>
              {fields.length > 0 && (
                <dl className="card-fields">
                  {fields.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {preview && <BodyPreview text={preview} cards={bundle.cards} clamp={!data.h} />}
              {!card.title && !preview && !fields.length && !card.shortcut && <div className="card-empty">더블클릭해서 쓰기</div>}
            </>
          )}
        </>
      )}

      {card.shortcut && !editing && (
        <button
          className="card-shortcut nodrag"
          title={card.shortcut.target}
          onClick={(e) => {
            e.stopPropagation();
            openShortcut(card.shortcut!);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <Icon name={card.shortcut.kind === 'url' ? 'link' : 'doc'} size={13} />
          <span>{shortcutName(card.shortcut)}</span>
          <b>열기</b>
        </button>
      )}

      {!far && (card.fullAnswer || error || otherTabs.length > 0) && (
        <div className="card-foot">
          {card.fullAnswer && <span>자세히 보기</span>}
          {otherTabs.length > 0 && <span>{otherTabs.map((t) => t.name).join(' · ')}에도 있음</span>}
          {error && <span className="card-error">{error}</span>}
        </div>
      )}
      {streaming && <div className="card-typing"><i /><i /><i /></div>}
    </div>
  );
}

export default memo(CardNode);
