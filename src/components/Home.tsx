// 홈(메인) 화면: 새로 시작하기(종류별) · 최근 프로젝트 · 계정.
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../store';
import { PROJECT_TYPES } from '../data/projectTypes';
import type { ProjectType } from '../types';
import { useSync } from '../sync/sync';
import { askConfirm, askText } from './Dialogs';
import { noteProjectDeleted, noteProjectRestored } from '../sync/sync';
import type { TrashItem } from '../storage/storage';
import { isApp } from '../platform';
import { importFromFolder, canUseFolders } from '../storage/storage';
import Icon, { type IconName } from './Icon';

const TYPE_ICON: Record<ProjectType, IconName> = { scenario: 'clapper', novel: 'book', study: 'cap', research: 'flask' };
const TYPE_LINE: Record<ProjectType, string> = {
  scenario: '씬·캐릭터·사건으로 영화·드라마 각본을',
  novel: '장면·인물·세계관으로 소설을',
  study: '개념·정의·문제로 공부하고 복습까지',
  research: '가설·자료·실험으로 연구를',
};

function ago(iso: string): string {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}일 전`;
  return new Date(iso).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
}

/** 프로젝트 타일의 미리보기: 카테고리 색으로 작은 카드들이 흩어진 모습 */
function Preview({ colors, seed }: { colors: string[]; seed: string }) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => ((h = (h * 1103515245 + 12345) >>> 0) % 1000) / 1000;
  const cs = colors.length ? colors.slice(0, 6) : ['#F6E3A6', '#D2E2F5', '#F5D3CF'];
  const cards = Array.from({ length: 5 }, (_, i) => ({ x: 8 + rnd() * 62, y: 10 + rnd() * 48, r: (rnd() - 0.5) * 6, c: cs[i % cs.length] }));
  return (
    <div className="home-preview">
      {cards.map((k, i) => (
        <i key={i} style={{ left: `${k.x}%`, top: `${k.y}%`, background: k.c, rotate: `${k.r}deg` }} />
      ))}
    </div>
  );
}

export default function Home({ onNew, onSettings }: { onNew: (t?: ProjectType) => void; onSettings: () => void }) {
  const projects = useApp((s) => s.projects);
  const bundle = useApp((s) => s.bundle);
  const app = useApp.getState();
  const { email, name, status } = useSync();
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<string | null>(null);
  const [trash, setTrash] = useState<TrashItem[]>([]);
  const [trashOpen, setTrashOpen] = useState(false);
  const loadTrash = () => app.storage.listTrash().then(setTrash).catch(() => setTrash([]));
  useEffect(() => {
    loadTrash();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects]);
  const list = useMemo(() => projects.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())), [projects, q]);
  const hour = new Date().getHours();
  const hello = hour < 6 ? '늦은 밤이네요' : hour < 12 ? '좋은 아침이에요' : hour < 18 ? '좋은 오후예요' : '좋은 저녁이에요';

  return (
    <div className="home">
      <header className="home-top" data-tauri-drag-region>
        <div className="home-brand">
          <span className="home-logo">C</span>
          <span>Cardboard</span>
        </div>
        <span className="grow" />
        {bundle && (
          <button className="btn ghost home-resume" onClick={() => useApp.setState({ home: false })} title="하던 프로젝트로 돌아가기">
            <span className="home-resume-label">이어서</span>
            <b>{bundle.project.name}</b>
          </button>
        )}
        <button className={`home-account ${email ? 'on' : ''}`} onClick={onSettings} title={email ? `${email} · ${status === 'idle' ? '동기화됨' : status === 'syncing' ? '맞추는 중' : ''}` : 'Google로 로그인하면 모든 기기에서 이어서 쓸 수 있어요'}>
          {email ? (
            <>
              <span className="home-avatar">{(name || email).slice(0, 1).toUpperCase()}</span>
              <span>{name || email}</span>
            </>
          ) : (
            '로그인'
          )}
        </button>
        <button className="icon-btn" onClick={onSettings} title="설정">
          <Icon name="settings" />
        </button>
      </header>

      <main className="home-body">
        <h1 className="home-hello">{hello}.</h1>
        <p className="home-sub">무엇을 쓰고 싶으세요?</p>

        <section className="home-new">
          {(Object.keys(PROJECT_TYPES) as ProjectType[]).map((t) => (
            <button key={t} className="home-type" onClick={() => onNew(t)}>
              <span className="home-type-icon">
                <Icon name={TYPE_ICON[t]} size={18} />
              </span>
              <b>{PROJECT_TYPES[t].label}</b>
              <span>{TYPE_LINE[t]}</span>
            </button>
          ))}
        </section>

        <section className="home-recent">
          <div className="home-recent-head">
            <h2>프로젝트</h2>
            <span className="count">{projects.length}</span>
            <span className="grow" />
            {projects.length > 5 && (
              <label className="home-search">
                <Icon name="search" size={14} />
                <input placeholder="찾기" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
            )}
            {canUseFolders() && (
              <button
                className="btn ghost small"
                onClick={async () => {
                  try {
                    await app.importBundle(await importFromFolder());
                  } catch (e) {
                    if ((e as Error).name !== 'AbortError') app.showToast((e as Error).message);
                  }
                }}
              >
                <Icon name="upload" size={13} /> 폴더에서 불러오기
              </button>
            )}
          </div>

          {projects.length === 0 ? (
            <div className="home-empty">
              <p>아직 프로젝트가 없어요. 위에서 종류를 골라 시작하세요.</p>
              {!email && <p className="hint">다른 기기에서 쓰던 카드가 있다면 오른쪽 위에서 로그인하면 불러옵니다.</p>}
            </div>
          ) : (
            <div className="home-grid">
              {list.map((p) => (
                <div key={p.id} className="home-tile" onClick={() => app.openProject(p.id)}>
                  <Preview colors={p.colors ?? []} seed={p.id} />
                  <div className="home-tile-info">
                    <b>{p.name}</b>
                    <span>
                      {PROJECT_TYPES[p.type as ProjectType]?.label ?? p.type}
                      {p.cards !== undefined ? ` · 카드 ${p.cards}장` : p.tabs ? ` · 탭 ${p.tabs}개` : ''} · {ago(p.updatedAt)}
                    </span>
                  </div>
                  <button
                    className="icon-btn ghost home-tile-more"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenu(menu === p.id ? null : p.id);
                    }}
                  >
                    <Icon name="more" />
                  </button>
                  {menu === p.id && (
                    <>
                      <div className="menu-scrim" onMouseDown={(e) => (e.stopPropagation(), setMenu(null))} onClick={(e) => e.stopPropagation()} />
                      <div className="menu home-tile-menu" onClick={(e) => e.stopPropagation()}>
                        <button
                          className="menu-item"
                          onClick={async () => {
                            setMenu(null);
                            const n = await askText('프로젝트 이름', p.name, '바꾸기');
                            if (!n?.trim()) return;
                            await app.openProject(p.id);
                            app.renameProject(n.trim());
                            await app.goHome();
                          }}
                        >
                          <Icon name="edit" size={14} />
                          <span className="menu-label">이름 바꾸기</span>
                        </button>
                        <button
                          className="menu-item danger"
                          onClick={async () => {
                            setMenu(null);
                            const ok = await askConfirm(`"${p.name}" 프로젝트를 지울까요?`, {
                              message: '휴지통으로 옮겨집니다. 30일 안에는 홈 화면 아래 휴지통에서 되돌릴 수 있어요.',
                              okLabel: '삭제',
                              danger: true,
                            });
                            if (!ok) return;
                            await app.deleteProject(p.id);
                            noteProjectDeleted(p.id);
                          }}
                        >
                          <Icon name="trash" size={14} />
                          <span className="menu-label">삭제</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
              <button className="home-tile add" onClick={() => onNew()}>
                <Icon name="plus" size={20} />
                <span>새 프로젝트</span>
              </button>
            </div>
          )}
        </section>

        {trash.length > 0 && (
          <section className="home-trash">
            <button className="home-trash-head" onClick={() => setTrashOpen((v) => !v)}>
              <Icon name="trash" size={14} />
              <span>휴지통</span>
              <span className="count">{trash.length}</span>
              <Icon name={trashOpen ? 'chevronDown' : 'chevronRight'} size={13} />
            </button>
            {trashOpen && (
              <div className="home-trash-list">
                <p className="hint">지운 지 30일이 지나면 자동으로 완전히 삭제됩니다.</p>
                {trash.map((it) => (
                  <div key={it.key} className="home-trash-row">
                    <b>{it.name}</b>
                    <span className="hint">
                      {PROJECT_TYPES[it.type as ProjectType]?.label ?? it.type} · {ago(it.deletedAt)} 지움
                    </span>
                    <span className="grow" />
                    <button
                      className="btn small"
                      onClick={async () => {
                        const id = await app.storage.restore(it.key);
                        if (id) noteProjectRestored(id);
                        await app.refreshProjects();
                        loadTrash();
                        app.showToast(`"${it.name}"을(를) 되돌렸습니다.`);
                      }}
                    >
                      되돌리기
                    </button>
                    <button
                      className="btn ghost small danger"
                      onClick={async () => {
                        const ok = await askConfirm(`"${it.name}"을(를) 완전히 지울까요?`, {
                          message: isApp() ? '맥의 휴지통으로 보냅니다. 앱에서는 더 이상 되돌릴 수 없어요.' : '되돌릴 수 없습니다.',
                          okLabel: '완전히 삭제',
                          danger: true,
                        });
                        if (!ok) return;
                        await app.storage.purge(it.key);
                        loadTrash();
                      }}
                    >
                      완전히 삭제
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
