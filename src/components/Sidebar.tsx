// 왼쪽: 프로젝트 전환 · 검색 · 카테고리별 색인 · 아래 도구
import { useMemo, useState } from 'react';
import { useApp, tabsOfCard } from '../store';
import { PROJECT_TYPES } from '../data/projectTypes';
import { plainText } from '../lib/markdown';
import { exportToFolder, importFromFolder, canUseFolders } from '../storage/storage';
import { exportManuscript } from '../lib/exporters';
import type { ProjectType } from '../types';
import Icon from './Icon';
import { askConfirm } from './dialogStore';
import { isApp, revealInFinder } from '../platform';
import { noteProjectDeleted } from '../sync/sync';
import AccountButton from './Account';
import { openImport } from '../import/openImport';
import Select from './Select';

interface Props {
  onNewProject: () => void;
  onSettings: () => void;
  onCategories: () => void;
  onProjectInfo: (id: string) => void;
  /** 카드·프로젝트로 이동한 뒤(좁은 화면이면 사이드바를 닫는다) */
  onNavigate?: () => void;
}

export default function Sidebar({ onNewProject, onSettings, onCategories, onProjectInfo, onNavigate }: Props) {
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
      app.showToast(`"${name}" 폴더에 저장됨`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') app.showToast(`내보내기 실패: ${(e as Error).message}`);
    }
  };
  const doImport = async () => {
    setProjMenu(false);
    try {
      await app.importBundle(await importFromFolder());
      
    } catch (e) {
      if ((e as Error).name !== 'AbortError') app.showToast((e as Error).message || 'Cardboard 프로젝트 폴더가 아닙니다');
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
                    onClick={() => {
                      setProjMenu(false);
                      onProjectInfo(bundle.project.id);
                    }}
                  >
                    <Icon name="edit" size={14} />
                    <span className="menu-label">프로젝트 정보</span>
                  </button>
                  <button
                    className="menu-item danger"
                    onClick={async () => {
                      setProjMenu(false);
                      const ok = await askConfirm(`"${bundle.project.name}" 프로젝트를 지울까요?`, {
                        message: '휴지통에서 30일 동안 복구할 수 있습니다.',
                        okLabel: '삭제',
                        danger: true,
                      });
                      if (ok) {
                        const id = bundle.project.id;
                        await app.deleteProject(id);
                        noteProjectDeleted(id);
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
            <Select
              variant="bare"
              className="small"
              align="right"
              title="정렬"
              value={sort}
              onChange={setSort}
              options={[
                { value: 'index', label: '색인순' },
                { value: 'recent', label: '최근 고친 순' },
                { value: 'title', label: '제목순' },
              ]}
            />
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
                    // 제목이 비었으면 본문 첫 줄 → 그것도 없으면 첫 속성 값(예: 이름)을 흐리게 보여 준다
                    const firstField = Object.values(c.fields).find((v) => v.trim()) ?? '';
                    const label = c.title.trim() || plainText(c.body).trim().split('\n')[0].slice(0, 40) || firstField.slice(0, 40);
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
                        <span className={`sb-title ${c.title.trim() ? '' : 'dim'}`}>{label}</span>
                        {n === 0 && <span className="sb-badge loose" title="캔버스에서 치운 카드 (어느 탭에도 없음)" />}
                        {n > 1 && <span className="sb-badge" title={`${n}개 탭에 있음`}>{n}</span>}
                      </div>
                    );
                  })}
              </div>
            ))}
          </nav>
        </>
      )}

      <div className="sb-foot" data-tauri-drag-region>
        {bundle && (
          <>
            <button className="icon-btn" onClick={onCategories} title="카테고리 관리">
              <Icon name="tag" />
            </button>
            <button className="icon-btn" onClick={() => openImport()} title="자료 불러오기 (PDF·Word·한글·유튜브·Claude 대화)">
              <Icon name="upload" />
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
        <span className="grow" data-tauri-drag-region />
        <AccountButton compact placement="up" />
        <button className="icon-btn" onClick={onSettings} title="설정">
          <Icon name="settings" />
        </button>
      </div>
    </aside>
  );
}
