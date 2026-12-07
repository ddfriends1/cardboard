// 고른 카드들의 새 연결 제안 → 고른 것만 선으로 추가
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { findLinks, type FoundLink } from '../claude/findLinks';
import Icon from './Icon';

export default function LinkFinderDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const bundle = useApp((s) => s.bundle)!;
  const [links, setLinks] = useState<FoundLink[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ran = useRef(false);

  const run = () => {
    setErr(null);
    setLinks(null);
    findLinks(ids)
      .then(setLinks)
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  };
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const picked = links?.filter((l) => l.pick).length ?? 0;
  const name = (id: string) => {
    const c = bundle.cards[id];
    return c ? `${c.index} ${c.title || c.body.split('\n')[0].slice(0, 20)}` : '';
  };
  const add = () => {
    const app = useApp.getState();
    const tabId = app.activeTabId!;
    for (const l of links ?? []) if (l.pick) app.addEdge(tabId, l.from, l.to, 'link', l.why);
    onClose();
  };

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal wide" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header className="modal-head">
          <h2>연결 찾기 · 카드 {ids.length}장</h2>
          <button className="icon-btn" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        {!links && !err && (
          <span className="import-status">
            <i className="spinner" />
            Claude가 연결을 찾는 중…
          </span>
        )}
        {err && <div className="error-text">{err}</div>}
        {links && links.length === 0 && <div className="hint">새로 이을 만한 관계가 없습니다.</div>}
        {links && links.length > 0 && (
          <div className="link-list">
            {links.map((l, i) => (
              <label key={i} className={`link-item ${l.pick ? 'on' : ''}`}>
                <input type="checkbox" checked={l.pick} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)))} />
                <span>
                  <b>{name(l.from)}</b> → <b>{name(l.to)}</b>
                  <span className="hint">{l.why}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <div className="row end">
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
          {err && (
            <button className="btn" onClick={run}>
              다시 시도
            </button>
          )}
          {links && links.length > 0 && (
            <button className="btn primary" disabled={!picked} onClick={add}>
              {picked}개 연결
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
