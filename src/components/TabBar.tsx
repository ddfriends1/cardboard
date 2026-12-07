// 위쪽: 탭(챕터·시퀀스 등) + 보기 전환 + 테마
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp, hasFlashcards, type View } from '../store';
import { THEMES } from '../data/themes';
import ThemeBackground from './ThemeBackground';
import Icon from './Icon';
import { askConfirm } from './dialogStore';

export default function TabBar({ onToggleSidebar }: { onToggleSidebar: () => void }) {
  const bundle = useApp((s) => s.bundle);
  const activeTabId = useApp((s) => s.activeTabId);
  const view = useApp((s) => s.view);
  const themeId = useApp((s) => s.settings.themeId);
  const app = useApp.getState();
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const [editing, setEditing] = useState<{ id: string; left: number; top: number } | null>(null);
  const openEditor = (id: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setEditing({ id, left: Math.min(r.left, window.innerWidth - 330), top: r.bottom + 6 });
  };
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);

  const views: { id: View; label: string }[] = [
    { id: 'canvas', label: '캔버스' },
    { id: 'graph', label: '그래프' },
    { id: 'timeline', label: '타임라인' },
    { id: 'board', label: '보드' },
    ...(hasFlashcards(bundle) ? [{ id: 'flashcards' as View, label: '복습' }] : []),
  ];

  return (
    <header className="topbar" data-tauri-drag-region>
      <button className="icon-btn" onClick={() => useApp.getState().goHome()} title="홈">
        <Icon name="home" />
      </button>
      <button className="icon-btn" onClick={onToggleSidebar} title="사이드바">
        <Icon name="sidebar" />
      </button>
      <div className="tabs" data-tauri-drag-region>
        {bundle?.project.tabs.map((t, i) => (
          <div
            key={t.id}
            className={`tab ${t.id === activeTabId && view === 'canvas' ? 'active' : ''} ${t.id === activeTabId ? 'current' : ''}`}
            draggable
            onDragStart={() => setDragFrom(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragFrom !== null && dragFrom !== i) app.moveTab(dragFrom, i);
              setDragFrom(null);
            }}
            onClick={() => app.setActiveTab(t.id)}
            onDoubleClick={(e) => openEditor(t.id, e.currentTarget)}
            onContextMenu={(e) => {
              e.preventDefault();
              openEditor(t.id, e.currentTarget);
            }}
            title={t.description ? `${t.name} — ${t.description}` : t.name}
          >
            <span>{t.name}</span>
            <button
              className="tab-more"
              title="탭 정보"
              onClick={(e) => {
                e.stopPropagation();
                openEditor(t.id, e.currentTarget.parentElement as HTMLElement);
              }}
            >
              <Icon name="more" size={16} />
            </button>
          </div>
        ))}
        {bundle && (
          <button className="tab-add" onClick={() => app.addTab(`탭 ${bundle.project.tabs.length + 1}`)} title="탭 추가">
            <Icon name="plus" size={14} />
          </button>
        )}
      </div>
      {editing && bundle && <TabEditor at={editing} onClose={() => setEditing(null)} />}
      <div className="topbar-right" data-tauri-drag-region>
        <div className="undo-group">
          <button className="icon-btn" disabled={!canUndo} onClick={() => app.undo()} title="되돌리기 (⌘Z)">
            <Icon name="undo" />
          </button>
          <button className="icon-btn" disabled={!canRedo} onClick={() => app.redo()} title="다시 하기 (⇧⌘Z)">
            <Icon name="redo" />
          </button>
        </div>
        {bundle && (
          <div className="seg">
            {views.map((v) => (
              <button key={v.id} className={view === v.id ? 'on' : ''} onClick={() => app.setView(v.id)}>
                {v.label}
              </button>
            ))}
          </div>
        )}
        <div className="rel">
          <button className="icon-btn" onClick={() => setThemeOpen((v) => !v)} title="테마">
            <Icon name="palette" />
          </button>
          {themeOpen && (
            <>
              <div className="menu-scrim" onMouseDown={() => setThemeOpen(false)} />
              <div className="menu right theme-menu">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    className={`theme-item ${t.id === themeId ? 'on' : ''}`}
                    onClick={() => {
                      app.setSettings({ themeId: t.id });
                      setThemeOpen(false);
                    }}
                  >
                    <span className="theme-thumb">
                      <ThemeBackground theme={t} zoom={0.6} className="thumb-bg" />
                      <i style={{ background: '#F6E3A6' }} />
                      <i style={{ background: '#D2E2F5' }} />
                    </span>
                    <span>{t.name}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/** 탭 정보: 이름 · 설명 · 삭제 */
function TabEditor({ at, onClose }: { at: { id: string; left: number; top: number }; onClose: () => void }) {
  const bundle = useApp((s) => s.bundle)!;
  const app = useApp.getState();
  const tab = bundle.project.tabs.find((t) => t.id === at.id);
  const [name, setName] = useState(tab?.name ?? '');
  const [desc, setDesc] = useState(tab?.description ?? '');
  if (!tab) return null;
  const save = () => {
    app.updateTab(tab.id, { name, description: desc });
    onClose();
  };
  return createPortal(
    <>
      <div className="menu-scrim fixed" onMouseDown={save} />
      <div
        className="menu tab-editor"
        style={{ position: 'fixed', left: at.left, top: at.top }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Enter' && (e.metaKey || (e.target as HTMLElement).tagName === 'INPUT')) save();
        }}
      >
        <label className="field-label">이름</label>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} />
        <label className="field-label">설명</label>
        <textarea rows={3} placeholder="이 탭에서 다루는 내용 (Claude에게도 전달됩니다)" value={desc} onChange={(e) => setDesc(e.target.value)} />
        <div className="row between">
          {bundle.project.tabs.length > 1 ? (
            <button
              className="btn ghost small danger"
              onClick={async () => {
                onClose();
                if (await askConfirm(`"${tab.name}" 탭을 삭제할까요?`, { message: '카드는 목록에 남습니다.', okLabel: '삭제', danger: true })) app.removeTab(tab.id);
              }}
            >
              <Icon name="trash" size={13} /> 탭 삭제
            </button>
          ) : (
            <span />
          )}
          <button className="btn primary small" onClick={save}>
            완료
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
