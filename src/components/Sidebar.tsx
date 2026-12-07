// 왼쪽: 프로젝트 전환 · 검색 · 카테고리별 색인 · 아래 도구
import { useMemo, useState } from 'react';
import { useApp, tabsOfCard } from '../store';
import { PROJECT_TYPES } from '../data/projectTypes';
import { plainText } from '../lib/markdown';
import { exportToFolder, importFromFolder, canUseFolders } from '../storage/storage';
import { exportManuscript } from '../lib/exporters';
import type { ProjectType } from '../types';
import Icon from './Icon';
import { askConfirm, askText } from './Dialogs';
import { isApp, revealInFinder } from '../platform';
import { noteProjectDeleted, useSync } from '../sync/sync';

/** 사이드바 아래: 로그인·동기화 상태 */
function SyncBadge({ onClick }: { onClick: () => void }) {
  const { status, error, email } = useSync();
  if (!email) return (
    <button className="sync-badge off" onClick={onClick} title="Google로 로그인하면 다른 기기와 카드가 맞춰집니다">
      로그인
    </button>
  );
  const label = { off: '', idle: '동기화됨', syncing: '맞추는 중', error: '오프라인' }[status];
  return (
    <button className={`sync-badge ${status}`} onClick={onClick} title={error ?? email}>
      <i />
      {label}
    </button>
  );
}

interface Props {
  onNewProject: () => void;
  onSettings: () => void;
  onCategories: () => void;
  /** 카드·프로젝트로 이동한 뒤(좁은 화면이면 사이드바를 닫는다) */
  onNavigate?: () => void;
}

export default function Sidebar({ onNewProject, onSettings, onCategories, onNavigate }: Props) {
  const projects = useApp((s) => s.projects);
  const bundle = useApp((s) => s.bundle);
  const selectedId = useApp((s) => s.selectedId);
  const app = useApp.getState();
  const [q, setQ] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [projMenu, setProjMenu] = useState(false);
  const [exportMenu, setExportMenu] = useState(false);
  const [sort, setSort] = useState<'index' | 'recent' | 'title'>('index');

  const groups = useMemo(() => {
    if (!bundle) return [];
    const needle = q.trim().toLowerCase();
    const match = (id: string) => {
      const c = bundle.cards[id];
      if (!needle) return true;
      return [c.index, c.title, c.body, ...Object.values(c.fields), ...c.aliases].some((t) => t.toLowerCase().includes(needle));
    };
    const sorter = (a: string, b: string) => {
      const A = bundle.cards[a], B = bundle.cards[b];
      if (sort === 'recent') return B.updatedAt.localeCompare(A.updatedAt);
      if (sort === 'title') return (A.title || '￿').localeCompare(B.title || '￿', 'ko');
      return A.index.localeCompare(B.index, undefined, { numeric: true });
    };
    return bundle.project.categories
      .map((cat) => ({ cat, ids: Object.keys(bundle.cards).filter((id) => bundle.cards[id].categoryId === cat.id && match(id)).sort(sorter) }))
      .filter((g) => !needle || g.ids.length > 0);
  }, [bundle, q, sort]);

  const doExport = async () => {
    setExportMenu(false);
    if (!bundle) return;
    try {
      const name = await exportToFolder(bundle);
      app.showToast(`"${name}" 폴더에 마크다운으로 저장했습니다.`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') app.showToast(`내보내기 실패: ${(e as Error).message}`);
    }
  };
  const doImport = async () => {
    setProjMenu(false);
    try {
      await app.importBundle(await importFromFolder());
      app.showToast('폴더에서 프로젝트를 불러왔습니다.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') app.showToast((e as Error).message || 'Cardboard 프로젝트 폴더가 아닌 것 같아요.');
    }
  };

  return (
    <aside className="sidebar">
      <div className="sb-head" data-tauri-drag-region>
        <button className="project-switch" onClick={() => setProjMenu((v) => !v)}>
          <span className="project-mark">{bundle ? bundle.project.name.slice(0, 1) : 'C'}</span>
          <span className="project-text">
            <span className="project-name">{bundle?.project.name ?? 'Cardboard'}</span>
            {bundle && <span className="project-type">{PROJECT_TYPES[bundle.project.type].label}</span>}
          </span>
          <Icon name="chevronDown" size={14} />
        </button>
        {projMenu && (
          <>
            <div className="menu-scrim" onMouseDown={() => setProjMenu(false)} />
            <div className="menu project-menu">
              <button
                className="menu-item"
                onClick={() => {
                  setProjMenu(false);
                  app.goHome();
                }}
              >
                <Icon name="home" size={14} />
                <span className="menu-label">홈으로</span>
              </button>
              <div className="menu-sep" />
              <div className="menu-label-row">프로젝트</div>
              {projects.map((p) => (
                <button
                  key={p.id}
                  className={`menu-item ${p.id === bundle?.project.id ? 'on' : ''}`}
                  onClick={() => {
                    app.openProject(p.id);
                    onNavigate?.();
                    setProjMenu(false);
                  }}
                >
                  <span className="menu-label">{p.name}</span>
                  <span className="menu-meta">{PROJECT_TYPES[p.type as ProjectType]?.label}</span>
                </button>
              ))}
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  setProjMenu(false);
                  onNewProject();
                }}
              >
                <Icon name="plus" size={14} />
                <span className="menu-label">새 프로젝트</span>
              </button>
              {canUseFolders() && (
                <button className="menu-item" onClick={doImport}>
                  <Icon name="upload" size={14} />
                  <span className="menu-label">폴더에서 불러오기</span>
                </button>
              )}
              {bundle && (
                <>
                  <div className="menu-sep" />
                  {isApp() && (
                    <button
                      className="menu-item"
                      onClick={async () => {
                        setProjMenu(false);
                        await app.flush();
                        const root = await app.dataRoot();
                        const dir = await (app.storage as { dirOf?: (id: string) => Promise<string | undefined> }).dirOf?.(bundle.project.id);
                        revealInFinder(dir ? `${root}/${dir}` : root);
                      }}
                    >
                      <Icon name="layers" size={14} />
                      <span className="menu-label">Finder에서 보기</span>
                    </button>
                  )}
                  <button
                    className="menu-item"
                    onClick={async () => {
                      setProjMenu(false);
                      const name = await askText('프로젝트 이름', bundle.project.name, '바꾸기');
                      if (name?.trim()) app.renameProject(name.trim());
                    }}
                  >
                    <Icon name="edit" size={14} />
                    <span className="menu-label">이름 바꾸기</span>
                  </button>
                  <button
                    className="menu-item danger"
                    onClick={async () => {
                      setProjMenu(false);
                      const ok = await askConfirm(`"${bundle.project.name}" 프로젝트를 지울까요?`, {
                        message: '휴지통으로 옮겨집니다. 30일 안에는 홈 화면 아래 휴지통에서 되돌릴 수 있어요.',
                        okLabel: '삭제',
                        danger: true,
                      });
                      if (ok) {
                        const id = bundle.project.id;
                        await app.deleteProject(id);
                        noteProjectDeleted(id);
                        app.showToast('프로젝트를 지웠습니다.');
                      }
                    }}
                  >
                    <Icon name="trash" size={14} />
                    <span className="menu-label">프로젝트 삭제</span>
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {bundle && (
        <>
          <div className="sb-search">
            <Icon name="search" size={14} />
            <input placeholder="검색" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="bare small" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} title="정렬">
              <option value="index">색인순</option>
              <option value="recent">최근</option>
              <option value="title">제목순</option>
            </select>
          </div>

          <nav className="sb-index">
            {groups.map(({ cat, ids }) => (
              <div key={cat.id} className="sb-group">
                <button className="sb-cat" onClick={() => setCollapsed((c) => ({ ...c, [cat.id]: !c[cat.id] }))}>
                  <Icon name={collapsed[cat.id] ? 'chevronRight' : 'chevronDown'} size={12} className="sb-caret" />
                  <span className="swatch-sm" style={{ background: cat.color }} />
                  <span className="sb-cat-name">{cat.name}</span>
                  <span className="sb-count">{ids.length || ''}</span>
                </button>
                {!collapsed[cat.id] &&
                  ids.map((id) => {
                    const c = bundle.cards[id];
                    const n = tabsOfCard(bundle, id).length;
                    const label = c.title || plainText(c.body).split('\n')[0].slice(0, 40);
                    return (
                      <div
                        key={id}
                        className={`sb-card ${selectedId === id ? 'active' : ''}`}
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData('application/cardboard-card', id)}
                        onClick={() => {
                          app.focusCard(id);
                          onNavigate?.();
                        }}
                        title="클릭: 카드로 이동 · 캔버스로 끌어다 놓기: 이 탭에도 배치"
                      >
                        <span className="sb-idx">{c.index}</span>
                        <span className={`sb-title ${c.title ? '' : 'dim'}`}>{label}</span>
                        {n === 0 && <span className="sb-badge" title="어느 탭에도 놓이지 않음">·</span>}
                        {n > 1 && <span className="sb-badge" title={`${n}개 탭에 있음`}>{n}</span>}
                      </div>
                    );
                  })}
              </div>
            ))}
          </nav>
        </>
      )}

      <div className="sb-foot">
        {bundle && (
          <>
            <button className="icon-btn" onClick={onCategories} title="카테고리 관리">
              <Icon name="tag" />
            </button>
            <div className="rel">
              <button className="icon-btn" onClick={() => setExportMenu((v) => !v)} title="내보내기">
                <Icon name="download" />
              </button>
              {exportMenu && (
                <>
                  <div className="menu-scrim" onMouseDown={() => setExportMenu(false)} />
                  <div className="menu up left">
                    <div className="menu-label-row">원고로 내보내기</div>
                    {(
                      [
                        ['fountain', 'Fountain (시나리오 양식)'],
                        ['doc', 'Word 문서'],
                        ['pdf', 'PDF'],
                        ['md', '마크다운 한 파일'],
                      ] as const
                    ).map(([f, label]) => (
                      <button
                        key={f}
                        className="menu-item"
                        onClick={() => {
                          exportManuscript(bundle, f);
                          setExportMenu(false);
                        }}
                      >
                        <Icon name="doc" size={14} />
                        <span className="menu-label">{label}</span>
                      </button>
                    ))}
                    {canUseFolders() && (
                      <>
                        <div className="menu-sep" />
                        <button className="menu-item" onClick={doExport}>
                          <Icon name="download" size={14} />
                          <span className="menu-label">프로젝트 폴더로 저장 (Obsidian 호환)</span>
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </>
        )}
        <span className="grow" />
        <SyncBadge onClick={onSettings} />
        <button className="icon-btn" onClick={onSettings} title="설정">
          <Icon name="settings" />
        </button>
      </div>
    </aside>
  );
}
