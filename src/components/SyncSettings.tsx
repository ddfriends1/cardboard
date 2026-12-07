// 설정 > 저장 위치
import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { isApp, invoke, revealInFinder } from '../platform';

export function StorageSettings() {
  const settings = useApp((s) => s.settings);
  const set = useApp((s) => s.setSettings);
  const [root, setRoot] = useState('');
  useEffect(() => {
    useApp.getState().dataRoot().then(setRoot);
  }, [settings.dataDir]);
  if (!isApp()) {
    return (
      <p className="hint">
        이 브라우저에 저장됩니다. 다른 기기와 맞추려면 계정·동기화에서 로그인하세요.
      </p>
    );
  }
  return (
    <div className="form-grid">
      <label>저장 폴더</label>
      <div className="row">
        <input readOnly value={root} className="mono small-text" />
        <button
          className="btn ghost"
          onClick={async () => {
            const p = await invoke<string | null>('pick_folder', { prompt: '저장 폴더 선택' });
            if (p) set({ dataDir: p.replace(/\/$/, '') });
          }}
        >
          바꾸기
        </button>
        <button className="btn ghost" onClick={() => revealInFinder(root)}>
          Finder
        </button>
      </div>
      <span />
      <span className="hint">
        프로젝트는 폴더, 카드는 마크다운 파일로 저장됩니다. Obsidian 보관함으로 열 수 있습니다.
        {settings.dataDir && (
          <>
            {' '}
            <button className="text-btn" onClick={() => set({ dataDir: '' })}>
              기본 위치로
            </button>
          </>
        )}
      </span>
    </div>
  );
}
