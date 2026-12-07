// 위쪽: 탭(챕터·시퀀스 등) + 보기 전환 + 테마
import { useState } from 'react';
import { useApp, hasFlashcards, type View } from '../store';
import { THEMES } from '../data/themes';
import ThemeBackground from './ThemeBackground';
import Icon from './Icon';
import { askConfirm } from './Dialogs';

export default function TabBar({ onToggleSidebar }: { onToggleSidebar: () => void }) {
  const bundle = useApp((s) => s.bundle);
  const activeTabId = useApp((s) => s.activeTabId);
  const view = useApp((s) => s.view);
  const themeId = useApp((s) => s.settings.themeId);
  const app = useApp.getState();
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const [editing, setEditing] = useState<string | null>(null);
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
      <button className="icon-btn" onClick={onToggleSidebar} title="사이드바">
        <Icon name="sidebar" />
      </button>
      <button className="icon-btn" onClick={() => useApp.getState().goHome()} title="홈">
        <Icon name="home" />
      </button>
      <div className="tabs" data-tauri-drag-region>
        {bundle?.project.tabs.map((t, i) => (
          <div
            key={t.id}
            className={`tab ${t.id === activeTabId && view === 'canvas' ? 'active' : ''} ${t.id === activeTabId ? 'current' : ''}`}
            draggable={editing !== t.id}
            onDragStart={() => setDragFrom(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragFrom !== null && dragFrom !== i) app.moveTab(dragFrom, i);
              setDragFrom(null);
            }}
            onClick={() => app.setActiveTab(t.id)}
            onDoubleClick={() => setEditing(t.id)}
            title="더블클릭해서 이름 바꾸기 · 끌어서 순서 바꾸기"
          >
            {editing === t.id ? (
              <input
                autoFocus
                className="tab-input"
                defaultValue={t.name}
                onBlur={(e) => {
                  app.renameTab(t.id, e.target.value.trim() || t.name);
                  setEditing(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            ) : (
              <span>{t.name}</span>
            )}
            {bundle.project.tabs.length > 1 && editing !== t.id && (
              <button
                className="tab-x"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (await askConfirm(`"${t.name}" 탭을 지울까요?`, { message: '카드는 목록에 남습니다.', okLabel: '삭제', danger: true })) app.removeTab(t.id);
                }}
              >
                <Icon name="x" size={11} />
              </button>
            )}
          </div>
        ))}
        {bundle && (
          <button className="tab-add" onClick={() => app.addTab(`탭 ${bundle.project.tabs.length + 1}`)} title="탭 추가">
            <Icon name="plus" size={14} />
          </button>
        )}
      </div>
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
