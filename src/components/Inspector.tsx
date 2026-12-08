// 오른쪽 패널: 카드 속성 / 선 모양 / 여러 장 선택 시 Claude 일괄 작업
import { useEffect, useState } from 'react';
import { useApp, categoryOf, tabsOfCard, CARD_W, DEFAULT_LOOKS } from '../store';
import { connections } from '../lib/links';
import { getTheme } from '../data/themes';
import { PASTELS, textColorFor, isHardToRead } from '../lib/color';
import { markdownToHtml, plainText } from '../lib/markdown';
import { askClaude, continueThread, acceptSuggestion, BATCH_PRESETS } from '../claude/claude';
import { endShape } from '../lib/geometry';
import { AI_CATEGORY_ID } from '../data/projectTypes';
import type { EdgeEnd, EdgeLook } from '../types';
import CardEditor from './CardEditor';
import Icon from './Icon';
import { askConfirm } from './dialogStore';
import Select from './Select';
import { openLinkFinder } from '../claude/openLinkFinder';
import { openShortcut, toUrl } from '../lib/shortcut';
import { isApp, revealInFinder } from '../platform';

export default function Inspector() {
  const multi = useApp((s) => s.multiSelected);
  const selectedId = useApp((s) => s.selectedId);
  const edgeId = useApp((s) => s.selectedEdgeId);
  const multiEdges = useApp((s) => s.multiEdges);
  let panel: React.ReactNode = null;
  if (edgeId) panel = <EdgePanel key={edgeId} id={edgeId} />;
  else if (multi.length > 1) panel = <BatchPanel ids={multi} />;
  else if (multiEdges.length > 1) panel = <MultiEdgePanel ids={multiEdges} />;
  else if (selectedId) panel = <CardPanel key={selectedId} id={selectedId} />;
  if (!panel) return null;
  return (
    <>
      <ResizeGrip />
      {panel}
    </>
  );
}

const INS_W_KEY = 'cardboard.inspectorWidth';
const applyWidth = (w: number) => document.documentElement.style.setProperty('--ins-w', `${w}px`);
applyWidth(Number(localStorage.getItem(INS_W_KEY)) || 320);

/** 오른쪽 패널 왼쪽 가장자리를 끌어 너비 조절 (긴 답변을 넓게 보기) */
function ResizeGrip() {
  const [on, setOn] = useState(false);
  return (
    <div
      className={`ins-resize ${on ? 'on' : ''}`}
      title="끌어서 패널 너비 조절 · 더블클릭하면 기본 너비"
      onDoubleClick={() => {
        applyWidth(320);
        localStorage.setItem(INS_W_KEY, '320');
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        setOn(true);
        const move = (ev: PointerEvent) => {
          const w = Math.round(Math.min(Math.max(window.innerWidth - ev.clientX, 280), Math.min(760, window.innerWidth * 0.6)));
          applyWidth(w);
          localStorage.setItem(INS_W_KEY, String(w));
        };
        const up = () => {
          setOn(false);
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      }}
    />
  );
}

function Section({ title, children, defaultOpen = true, count }: { title: string; children: React.ReactNode; defaultOpen?: boolean; count?: number }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="ins-section">
      <button className="ins-section-head" onClick={() => setOpen((v) => !v)}>
        <span>{title}</span>
        {count !== undefined && <span className="count">{count}</span>}
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} />
      </button>
      {open && <div className="ins-section-body">{children}</div>}
    </section>
  );
}

/** 속성 한 줄: 이름(눌러서 고치기) · 값 · 지우기 */
function PropRow({ name, value, onValue, onRename, onRemove }: { name: string; value: string; onValue: (v: string) => void; onRename: (to: string) => boolean; onRemove: () => void }) {
  const [draft, setDraft] = useState(name);
  const [dup, setDup] = useState(false);
  useEffect(() => setDraft(name), [name]);
  const commit = () => {
    const ok = onRename(draft.trim());
    setDup(!ok);
    if (!ok || !draft.trim()) setDraft(name);
  };
  return (
    <div className="prop">
      <input
        className={`prop-name ${dup ? 'invalid' : ''}`}
        value={draft}
        title={dup ? '같은 이름의 속성이 이미 있어요' : '눌러서 속성 이름 바꾸기'}
        onChange={(e) => {
          setDraft(e.target.value);
          setDup(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setDraft(name);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      <textarea className="prop-value" rows={1} value={value} onChange={(e) => onValue(e.target.value)} />
      <button className="icon-btn ghost" title="속성 지우기" onClick={onRemove}>
        <Icon name="x" size={12} />
      </button>
    </div>
  );
}

function CardPanel({ id }: { id: string }) {
  const bundle = useApp((s) => s.bundle)!;
  const card = bundle.cards[id];
  const activeTabId = useApp((s) => s.activeTabId)!;
  const streaming = useApp((s) => s.streaming[id]);
  const error = useApp((s) => s.errors[id]);
  const app = useApp.getState();
  const [newField, setNewField] = useState('');
  if (!card) return null;

  const cat = categoryOf(bundle, card);
  const color = card.color ?? cat.color;
  const links = connections(id, bundle);
  const tabs = tabsOfCard(bundle, id);
  const onActive = tabs.some((t) => t.id === activeTabId);
  const isUrl = !!card.source && /^https?:\/\//.test(card.source);
  const isImage = isUrl && /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(card.source!);
  const userCats = bundle.project.categories.filter((c) => c.id !== AI_CATEGORY_ID || card.categoryId === AI_CATEGORY_ID);

  const LinkItem = ({ cid }: { cid: string }) => {
    const c = bundle.cards[cid];
    if (!c) return null;
    const label = c.title || plainText(c.body).slice(0, 30);
    return (
      <button className="link-row" onClick={() => app.focusCard(cid)}>
        <span className="swatch-sm" style={{ background: c.color ?? categoryOf(bundle, c).color }} />
        <span className="mono">{c.index}</span>
        <span className="link-title">{label}</span>
      </button>
    );
  };

  return (
    <aside className="inspector">
      <header className="ins-head">
        <span className="index-chip" style={{ background: color, color: textColorFor(color) }}>
          {card.index}
        </span>
        <Select
          variant="bare"
          className="grow-select"
          value={card.categoryId}
          title="카테고리 (바꾸면 색인도 새 접두어로 바뀝니다)"
          options={userCats.map((c) => ({ value: c.id, label: c.name, color: c.color, hint: c.prefix }))}
          onChange={(v) => app.updateCard(id, { categoryId: v })}
        />
        <button className="icon-btn" onClick={() => app.select(null)} title="닫기">
          <Icon name="x" />
        </button>
      </header>

      <div className="ins-scroll">
        <textarea
          className="ins-title"
          rows={1}
          placeholder="제목"
          value={card.title}
          disabled={streaming}
          onChange={(e) => app.updateCard(id, { title: e.target.value.replace(/\n/g, ' ') })}
        />
        {card.aliases.length > 0 && <div className="hint">예전 색인: {card.aliases.join(', ')} (링크는 자동으로 고쳐졌어요)</div>}

        {card.shortcut && (
          <div className="shortcut-box">
            <div className="label">{card.shortcut.kind === 'url' ? '링크 바로가기' : '파일 바로가기'}</div>
            <input
              key={card.shortcut.target}
              defaultValue={card.shortcut.target}
              readOnly={card.shortcut.kind === 'file'}
              onBlur={(e) => {
                const url = card.shortcut!.kind === 'url' ? toUrl(e.target.value) : null;
                if (url && url !== card.shortcut!.target) app.updateCard(id, { shortcut: { kind: 'url', target: url } });
              }}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <div className="row">
              <button className="btn small" onClick={() => openShortcut(card.shortcut!)}>
                열기
              </button>
              {card.shortcut.kind === 'file' && isApp() && (
                <button className="btn ghost small" onClick={() => revealInFinder(card.shortcut!.target).catch(() => {})}>
                  Finder에서 보기
                </button>
              )}
              <button className="btn ghost small" onClick={() => app.updateCard(id, { shortcut: undefined })}>
                바로가기 해제
              </button>
            </div>
          </div>
        )}

        <CardEditor cardId={id} />

        {card.author === 'claude' ? (
          <div className="claude-block">
            {streaming && <div className="hint">Claude가 답을 쓰는 중…</div>}
            {error && <div className="error-text">{error}</div>}
            {card.fullAnswer && (
              <details open className="detail">
                <summary>자세히 보기</summary>
                <div className="md" dangerouslySetInnerHTML={{ __html: markdownToHtml(card.fullAnswer, { rich: true }) }} />
              </details>
            )}
            {card.suggestions?.length ? (
              <div className="suggestions">
                <div className="label">새 카드 제안</div>
                {card.suggestions.map((s, i) => (
                  <button key={i} className="suggestion" onClick={() => acceptSuggestion(id, i)} title={s.note}>
                    <Icon name="plus" size={14} />
                    <span className="mono">{s.prefix}</span>
                    <span>{s.title}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {!streaming && (
              <button className="btn" onClick={() => continueThread(id)}>
                <Icon name="reply" size={14} /> 이어서 쓰기
              </button>
            )}
          </div>
        ) : (
          <div className="claude-block">
            <label className="switch-row">
              <span>
                <Icon name="sparkle" size={14} /> Claude에게 보내기
              </span>
              <input type="checkbox" className="switch" checked={card.sendToClaude} onChange={(e) => app.updateCard(id, { sendToClaude: e.target.checked })} />
            </label>
            {card.sendToClaude && (
              <>
                <button className="btn primary" disabled={!card.title.trim() && !card.body.trim()} onClick={() => askClaude([id])}>
                  <Icon name="send" size={14} /> 보내기
                </button>
                <div className="hint">{useApp.getState().settings.contextScope === 'full' ? '탭 전체와 대화 흐름을 보냅니다' : '연결된 카드와 대화 흐름을 보냅니다'}</div>
              </>
            )}
          </div>
        )}

        <Section title="모양">
          <div className="palette">
            {PASTELS.map((p) => (
              <button key={p} className={`swatch ${p.toLowerCase() === color.toLowerCase() ? 'on' : ''}`} style={{ background: p }} onClick={() => app.updateCard(id, { color: p })} title={p} />
            ))}
            <label className="swatch custom" title="직접 고르기">
              <input type="color" value={color} onChange={(e) => app.updateCard(id, { color: e.target.value })} />
            </label>
          </div>
          {card.color && (
            <button className="text-btn" onClick={() => app.updateCard(id, { color: undefined })}>
              카테고리 색으로 되돌리기
            </button>
          )}
          {isHardToRead(color) && <div className="error-text">글자가 잘 보이지 않는 색입니다</div>}
        </Section>

        <Section title="속성" count={Object.keys(card.fields).length}>
          {Object.entries(card.fields).map(([k, v]) => (
            <PropRow
              key={k}
              name={k}
              value={v}
              onValue={(val) => app.updateCard(id, { fields: { ...card.fields, [k]: val } })}
              onRename={(to) => {
                if (!to || to === k) return true;
                if (to in card.fields) return false;
                // 순서를 지키면서 이름만 바꾼다
                app.updateCard(id, { fields: Object.fromEntries(Object.entries(card.fields).map(([kk, vv]) => [kk === k ? to : kk, vv])) });
                return true;
              }}
              onRemove={() => {
                const { [k]: _, ...rest } = card.fields;
                app.updateCard(id, { fields: rest });
              }}
            />
          ))}
          <form
            className="prop"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newField.trim()) return;
              app.updateCard(id, { fields: { ...card.fields, [newField.trim()]: '' } });
              setNewField('');
            }}
          >
            <input className="add-input" placeholder="속성 추가" value={newField} onChange={(e) => setNewField(e.target.value)} />
          </form>
          <div className="prop">
            <label>출처</label>
            <input placeholder="URL, 책, 논문" value={card.source ?? ''} onChange={(e) => app.updateCard(id, { source: e.target.value || undefined })} />
            {isUrl && (
              <a className="icon-btn ghost" href={card.source} target="_blank" rel="noreferrer" title="열기">
                <Icon name="link" size={13} />
              </a>
            )}
          </div>
          {isImage && <img className="ins-image" src={card.source} alt="" />}
        </Section>

        <Section title="연결" count={links.out.length + links.back.length}>
          {links.out.length === 0 && links.back.length === 0 && <div className="hint">연결 없음</div>}
          {links.out.length > 0 && <div className="label">이 카드가 가리킴</div>}
          {links.out.map((cid) => <LinkItem key={cid} cid={cid} />)}
          {links.back.length > 0 && <div className="label">이 카드를 가리킴</div>}
          {links.back.map((cid) => <LinkItem key={cid} cid={cid} />)}
        </Section>

        <Section title="놓인 탭" count={tabs.length}>
          <div className="chips">
            {tabs.map((t) => (
              <span key={t.id} className={`chip ${t.id === activeTabId ? 'on' : ''}`}>
                {t.name}
              </span>
            ))}
            {!onActive && (
              <button
                className="chip add"
                onClick={() => {
                  const n = bundle.canvases[activeTabId].placements.length;
                  app.placeCard(id, activeTabId, (n % 5) * (CARD_W + 40), Math.floor(n / 5) * 220);
                }}
              >
                + 현재 탭에도 놓기
              </button>
            )}
          </div>
        </Section>

        {card.history?.length ? (
          <Section title="버전 기록" count={card.history.length} defaultOpen={false}>
            {[...card.history].reverse().map((h) => (
              <div key={h.at} className="history-row">
                <span className="mono">{new Date(h.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                <span className="history-text">{h.title || plainText(h.body).slice(0, 30)}</span>
                <button className="text-btn" onClick={() => app.restoreVersion(id, h.at)}>
                  되돌리기
                </button>
              </div>
            ))}
          </Section>
        ) : null}
      </div>

      <footer className="ins-foot">
        <button className="btn ghost" onClick={() => app.duplicateCard(id)} title="새 색인으로 복제">
          <Icon name="copy" size={14} /> 복제
        </button>
        {onActive && (
          <button className="btn ghost" onClick={() => app.removeFromTab(id, activeTabId)}>
            캔버스에서 치우기
          </button>
        )}
        <button className="btn ghost danger" onClick={async () => (await askConfirm(`${card.index} 카드를 지울까요?`, { message: '모든 탭에서 삭제됩니다.', okLabel: '삭제', danger: true })) && app.deleteCard(id)}>
          <Icon name="trash" size={14} /> 삭제
        </button>
      </footer>
    </aside>
  );
}

// ---------------- 선 모양 ----------------
const ENDS: { id: EdgeEnd; label: string }[] = [
  { id: 'none', label: '없음' },
  { id: 'arrow', label: '화살표' },
  { id: 'open', label: '열린 화살표' },
  { id: 'dot', label: '점' },
  { id: 'bar', label: '막대' },
];

function EndPreview({ kind, flip }: { kind: EdgeEnd; flip?: boolean }) {
  const shape = endShape(kind, { x: 22, y: 8 }, 0, 1.5);
  return (
    <svg width="28" height="16" viewBox="0 0 28 16" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      <path d="M3 8 H22" stroke="currentColor" strokeWidth={1.5} />
      {shape && <path d={shape.d} fill={shape.fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />}
    </svg>
  );
}

function EdgePanel({ id }: { id: string }) {
  const bundle = useApp((s) => s.bundle)!;
  const themeId = useApp((s) => s.settings.themeId);
  const tabId = useApp((s) => s.activeTabId)!;
  const defaults = useApp((s) => s.settings.edgeDefaults);
  const app = useApp.getState();
  const edge = bundle.canvases[tabId]?.edges.find((e) => e.id === id);
  if (!edge) return null;
  const look: EdgeLook = { ...defaults[edge.kind], ...edge.look };
  const set = (p: Partial<EdgeLook>) => app.updateEdge(tabId, id, p);
  const themePinned = getTheme(themeId).edge.anchor === 'top';
  const s = bundle.cards[edge.source];
  const t = bundle.cards[edge.target];

  return (
    <aside className="inspector">
      <header className="ins-head">
        <span className="ins-head-title">{edge.kind === 'conversation' ? '대화 선' : '연결 선'}</span>
        <button className="icon-btn" onClick={() => app.selectEdge(null)} title="닫기">
          <Icon name="x" />
        </button>
      </header>
      <div className="ins-scroll">
        <div className="hint">
          {s?.index} → {t?.index} · 끝점과 가운데 손잡이를 끌어 조정 (더블클릭: 자동)
        </div>
        <div className="field">
          <div className="label">관계</div>
          <input key={edge.id} defaultValue={edge.note ?? ''} placeholder="이 선이 뜻하는 관계" onBlur={(e) => e.target.value.trim() !== (edge.note ?? '') && app.setEdgeNote(tabId, id, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.target as HTMLInputElement).blur()} />
        </div>
        {(edge.ends || edge.bend) && (
          <button className="btn ghost left" onClick={() => app.setEdgeGeometry(tabId, id, { ends: undefined, bend: undefined })}>
            위치 자동으로
          </button>
        )}

        <div className="field">
          <div className="label">경로</div>
          <div className="seg full">
            {(['auto', 'curve', 'straight', 'step'] as const).map((p) => (
              <button key={p} className={look.path === p ? 'on' : ''} onClick={() => set({ path: p })}>
                {{ auto: themePinned ? '압정 실' : '테마 기본', curve: '곡선', straight: '직선', step: '직각' }[p]}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <div className="label">
            두께 <span className="mono">{look.width}px</span>
          </div>
          <input type="range" min={0.5} max={6} step={0.5} value={look.width} onChange={(e) => set({ width: Number(e.target.value) })} />
        </div>

        <div className="field">
          <div className="label">선 종류</div>
          <div className="seg full">
            {(['solid', 'dashed', 'dotted'] as const).map((d) => (
              <button key={d} className={look.dash === d ? 'on' : ''} onClick={() => set({ dash: d })}>
                {{ solid: '실선', dashed: '파선', dotted: '점선' }[d]}
              </button>
            ))}
          </div>
        </div>

        {(['start', 'end'] as const).map((which) => (
          <div className="field" key={which}>
            <div className="label">{which === 'start' ? '시작 끝' : '도착 끝'}</div>
            <div className="seg full">
              {ENDS.map((e) => (
                <button key={e.id} className={look[which] === e.id ? 'on' : ''} onClick={() => set({ [which]: e.id })} title={e.label}>
                  <EndPreview kind={e.id} flip={which === 'start'} />
                </button>
              ))}
            </div>
          </div>
        ))}

        <div className="field">
          <div className="label">색</div>
          <div className="palette">
            <button className={`swatch theme-default ${!look.color ? 'on' : ''}`} onClick={() => set({ color: undefined })} title="테마 색" />
            {['#1E1C19', '#6A655C', '#A8322A', '#C2410C', '#2F6B3A', '#1F5FAD', '#6D4AAE', '#FFFFFF'].map((c) => (
              <button key={c} className={`swatch ${look.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => set({ color: c })} />
            ))}
          </div>
        </div>

        <div className="stack">
          <button
            className="btn"
            onClick={() => {
              const { color: _c, ...rest } = look;
              app.setSettings({ edgeDefaults: { ...defaults, [edge.kind]: rest } });
              app.showToast('기본 모양으로 저장됨');
            }}
          >
            이 모양을 기본으로
          </button>
          <button className="btn ghost" onClick={() => app.updateEdge(tabId, id, undefined)}>
            기본 모양으로 되돌리기
          </button>
          <button
            className="btn ghost"
            onClick={() => app.setSettings({ edgeDefaults: { ...defaults, [edge.kind]: DEFAULT_LOOKS[edge.kind] } })}
            title="저장해 둔 기본 모양을 처음 상태로"
          >
            기본 모양 초기화
          </button>
        </div>
      </div>
      <footer className="ins-foot">
        <button className="btn ghost danger" onClick={() => app.removeEdge(tabId, id)}>
          <Icon name="trash" size={14} /> 선 삭제
        </button>
      </footer>
    </aside>
  );
}

function BatchPanel({ ids }: { ids: string[] }) {
  const bundle = useApp((s) => s.bundle)!;
  const [text, setText] = useState('');
  const cards = ids.map((i) => bundle.cards[i]).filter(Boolean);
  return (
    <aside className="inspector">
      <header className="ins-head">
        <span className="ins-head-title">{cards.length}장 선택됨</span>
      </header>
      <div className="ins-scroll">
        <div className="chips">
          {cards.map((c) => (
            <span key={c.id} className="chip">
              <span className="mono">{c.index}</span> {c.title}
            </span>
          ))}
        </div>
        <EdgeCountNote />
        <button className="btn" onClick={() => openLinkFinder(ids)} title="고른 카드들 사이의 관계를 Claude가 찾아 선으로 제안합니다">
          <Icon name="link" size={14} /> 연결 찾기
        </button>
        <div className="claude-block">
          <div className="label">
            <Icon name="sparkle" size={13} /> Claude에게 함께 보내기
          </div>
          <div className="stack">
            {BATCH_PRESETS.map((p) => (
              <button key={p.label} className="btn ghost left" onClick={() => askClaude(ids, p.prompt)}>
                {p.label}
              </button>
            ))}
          </div>
          <textarea className="textarea" placeholder="직접 요청 쓰기" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn primary" disabled={!text.trim()} onClick={() => askClaude(ids, text.trim())}>
            <Icon name="send" size={14} /> 보내기
          </button>
        </div>
      </div>
    </aside>
  );
}

/** 카드와 함께 선도 골라져 있으면 알려 준다 */
function EdgeCountNote() {
  const n = useApp((s) => s.multiEdges.length);
  return n ? <div className="hint">연결선 {n}개도 선택됨 (⌫: 선 삭제, 카드는 캔버스에서 치움)</div> : null;
}

/** 여러 선을 한꺼번에: 경로 · 두께 · 선 종류 · 끝 모양 · 삭제 */
function MultiEdgePanel({ ids }: { ids: string[] }) {
  const tabId = useApp((s) => s.activeTabId)!;
  const bundle = useApp((s) => s.bundle)!;
  const defaults = useApp((s) => s.settings.edgeDefaults);
  const app = useApp.getState();
  const edges = bundle.canvases[tabId]?.edges.filter((e) => ids.includes(e.id)) ?? [];
  if (!edges.length) return null;
  const looks = edges.map((e) => ({ ...defaults[e.kind], ...e.look }));
  /** 모두 같으면 그 값, 아니면 없음 */
  const same = <K extends keyof EdgeLook>(k: K) => (looks.every((l) => l[k] === looks[0][k]) ? looks[0][k] : undefined);
  const set = (p: Partial<EdgeLook>) => edges.forEach((e) => app.updateEdge(tabId, e.id, p));
  return (
    <aside className="inspector">
      <header className="ins-head">
        <span className="ins-head-title">연결선 {edges.length}개 선택됨</span>
        <button className="icon-btn" onClick={() => app.setMultiEdges([])} title="닫기">
          <Icon name="x" />
        </button>
      </header>
      <div className="ins-scroll">
        <div className="field">
          <div className="label">경로</div>
          <div className="seg full">
            {(['auto', 'curve', 'straight', 'step'] as const).map((p) => (
              <button key={p} className={same('path') === p ? 'on' : ''} onClick={() => set({ path: p })}>
                {{ auto: '테마 기본', curve: '곡선', straight: '직선', step: '직각' }[p]}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <div className="label">
            두께 <span className="mono">{same('width') ? `${same('width')}px` : '여러 값'}</span>
          </div>
          <input type="range" min={0.5} max={6} step={0.5} value={same('width') ?? 1.5} onChange={(e) => set({ width: Number(e.target.value) })} />
        </div>
        <div className="field">
          <div className="label">선 종류</div>
          <div className="seg full">
            {(['solid', 'dashed', 'dotted'] as const).map((d) => (
              <button key={d} className={same('dash') === d ? 'on' : ''} onClick={() => set({ dash: d })}>
                {{ solid: '실선', dashed: '파선', dotted: '점선' }[d]}
              </button>
            ))}
          </div>
        </div>
        {(['start', 'end'] as const).map((side) => (
          <div className="field" key={side}>
            <div className="label">{side === 'start' ? '시작 끝' : '도착 끝'}</div>
            <div className="seg full">
              {ENDS.map((o) => (
                <button key={o.id} title={o.label} className={same(side) === o.id ? 'on' : ''} onClick={() => set({ [side]: o.id })}>
                  <EndPreview kind={o.id} flip={side === 'start'} />
                </button>
              ))}
            </div>
          </div>
        ))}
        <button className="btn ghost left" onClick={() => edges.forEach((e) => (app.updateEdge(tabId, e.id, undefined), app.setEdgeGeometry(tabId, e.id, { ends: undefined, bend: undefined })))}>
          모양·위치를 기본으로
        </button>
      </div>
      <footer className="ins-foot">
        <button
          className="btn ghost danger"
          onClick={() => {
            edges.forEach((e) => app.removeEdge(tabId, e.id));
            app.setMultiEdges([]);
          }}
        >
          <Icon name="trash" size={14} /> 선 {edges.length}개 삭제
        </button>
      </footer>
    </aside>
  );
}
