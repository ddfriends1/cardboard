import { useEffect, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { useApp, hasFlashcards } from '../store';
import { getTheme } from '../data/themes';
import Sidebar from './Sidebar';
import TabBar from './TabBar';
import Canvas from './Canvas';
import Inspector from './Inspector';
import NewProjectDialog from './NewProjectDialog';
import SettingsDialog from './SettingsDialog';
import CategoryDialog from './CategoryDialog';
import { GraphView, TimelineView, BoardView, FlashcardView, ViewBg } from './Views';
import QuickNote from './QuickNote';
import Home from './Home';
import ProjectInfoDialog from './ProjectInfoDialog';
import ImportDialog from './ImportDialog';
import { onOpenImport, type ImportInit } from '../import/openImport';
import LinkFinderDialog from './LinkFinderDialog';
import { onOpenLinkFinder } from '../claude/openLinkFinder';
import type { ProjectType } from '../types';
import ErrorBoundary from './ErrorBoundary';
import { DialogHost } from './Dialogs';
import { startAutoSync } from '../sync/sync';

export default function App() {
  const init = useApp((s) => s.init);
  const bundle = useApp((s) => s.bundle);
  const view = useApp((s) => s.view);
  const settings = useApp((s) => s.settings);
  const toast = useApp((s) => s.toast);
  const selectedId = useApp((s) => s.selectedId);
  const edgeId = useApp((s) => s.selectedEdgeId);
  const multiCount = useApp((s) => s.multiSelected.length);
  const edgeCount = useApp((s) => s.multiEdges.length);
  const [dialog, setDialog] = useState<'new' | 'settings' | 'categories' | null>(null);
  const [newType, setNewType] = useState<ProjectType | undefined>();
  const [infoId, setInfoId] = useState<string | null>(null);
  const [importing, setImporting] = useState<ImportInit | null>(null);
  useEffect(() => onOpenImport(setImporting), []);
  const [linking, setLinking] = useState<string[] | null>(null);
  useEffect(() => onOpenLinkFinder(setLinking), []);
  const home = useApp((s) => s.home);
  // 좁은 화면(아이폰 등)에서는 사이드바를 닫은 채로 시작한다
  const narrow = () => window.innerWidth <= 960;
  const [sidebarOpen, setSidebarOpen] = useState(() => !narrow());

  useEffect(() => {
    // 처음 열 때: 프로젝트를 읽은 뒤 동기화(켜 둔 경우) 시작
    init().then(() => startAutoSync());
    // 창을 닫기 직전 예약된 저장을 바로 실행
    const flush = () => void useApp.getState().flush();
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, [init]);

  // ⌘Z 되돌리기 · ⇧⌘Z(또는 ⌘Y) 다시 하기 — 글을 쓰는 칸 안에서는 그 칸의 기본 되돌리기를 쓴다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const st = useApp.getState();
      if (st.home || !st.bundle) return;
      e.preventDefault();
      const redo = k === 'y' || e.shiftKey;
      if (redo) st.redo();
      else st.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 복습 보기는 공부·연구에만
  useEffect(() => {
    if (view === 'flashcards' && !hasFlashcards(bundle)) useApp.getState().setView('canvas');
  }, [view, bundle]);

  // 테마 색 토큰과 글꼴을 CSS 변수로 화면 전체에 적용
  const theme = getTheme(settings.themeId);
  useEffect(() => {
    const r = document.documentElement;
    const u = theme.ui;
    const vars: Record<string, string> = {
      '--app': u.app, '--panel': u.panel, '--text': u.text, '--muted': u.muted, '--faint': u.faint, '--border': u.border,
      '--accent': u.accent, '--accent-text': u.accentText, '--hover': u.hover, '--canvas-text': u.canvasText,
      '--card-shadow': theme.card.shadow, '--card-shadow-hover': theme.card.shadowHover, '--card-radius': `${theme.card.radius}px`,
      '--font': settings.fontFamily, '--fs': `${settings.fontSize}px`,
    };
    for (const [k, v] of Object.entries(vars)) r.style.setProperty(k, v);
    r.dataset.theme = theme.id;
    r.dataset.dark = String(theme.dark);
    r.style.colorScheme = theme.dark ? 'dark' : 'light';
  }, [theme, settings.fontFamily, settings.fontSize]);

  const showInspector = !home && bundle && view === 'canvas' && (selectedId || edgeId || multiCount > 1 || edgeCount > 1);

  return (
    <ReactFlowProvider>
      <div className="app">
        {home || !bundle ? (
          <Home
            onNew={(tp) => {
              setNewType(tp);
              setDialog('new');
            }}
            onSettings={() => setDialog('settings')}
            onProjectInfo={setInfoId}
          />
        ) : (
          <>
        {sidebarOpen && (
          <>
            <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />
            <Sidebar
              onNewProject={() => setDialog('new')}
              onSettings={() => setDialog('settings')}
              onCategories={() => setDialog('categories')}
              onProjectInfo={setInfoId}
              onNavigate={() => narrow() && setSidebarOpen(false)}
            />
          </>
        )}
        <main className="main">
          <TabBar onToggleSidebar={() => setSidebarOpen((v) => !v)} />
          <div className="work">
          {bundle && (
            <div className="view">
              {/* 타임라인·보드·복습은 내용이 스크롤되므로 바탕은 바깥에 고정해서 깐다 */}
              {(view === 'timeline' || view === 'board' || view === 'flashcards') && <ViewBg />}
              <ErrorBoundary key={`${view}-${bundle.project.id}`} label="이 보기">
                {view === 'canvas' && <Canvas />}
                {view === 'graph' && <GraphView />}
                {view === 'timeline' && <TimelineView />}
                {view === 'board' && <BoardView />}
                {view === 'flashcards' && <FlashcardView />}
              </ErrorBoundary>
            </div>
          )}
          {showInspector && (
            <ErrorBoundary key={selectedId ?? edgeId ?? 'multi'} label="오른쪽 패널">
              <Inspector />
            </ErrorBoundary>
          )}
          </div>
        </main>
          </>
        )}
        {dialog === 'new' && (
          <ErrorBoundary label="새 프로젝트 창" onClose={() => setDialog(null)}>
            <NewProjectDialog initialType={newType} onClose={() => setDialog(null)} />
          </ErrorBoundary>
        )}
        {dialog === 'settings' && (
          <ErrorBoundary label="설정 창" onClose={() => setDialog(null)}>
            <SettingsDialog onClose={() => setDialog(null)} />
          </ErrorBoundary>
        )}
        {dialog === 'categories' && bundle && (
          <ErrorBoundary label="카테고리 창" onClose={() => setDialog(null)}>
            <CategoryDialog onClose={() => setDialog(null)} />
          </ErrorBoundary>
        )}
        {bundle && !home && <QuickNote />}
        {importing && bundle && !home && (
          <ErrorBoundary label="자료 불러오기 창" onClose={() => setImporting(null)}>
            <ImportDialog init={importing} onClose={() => setImporting(null)} />
          </ErrorBoundary>
        )}
        {infoId && (
          <ErrorBoundary label="프로젝트 정보 창" onClose={() => setInfoId(null)}>
            <ProjectInfoDialog id={infoId} onClose={() => setInfoId(null)} />
          </ErrorBoundary>
        )}
        {linking && bundle && !home && (
          <ErrorBoundary label="연결 찾기 창" onClose={() => setLinking(null)}>
            <LinkFinderDialog ids={linking} onClose={() => setLinking(null)} />
          </ErrorBoundary>
        )}
        <DialogHost />
        {toast && <div className="toast">{toast}</div>}
      </div>
    </ReactFlowProvider>
  );
}
