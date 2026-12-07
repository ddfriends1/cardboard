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
        웹에서는 이 브라우저 안에 저장됩니다. 다른 기기와 함께 쓰려면 아래에서 Google로 로그인하세요. 마크다운 폴더로 저장하려면 사이드바 아래 내보내기를 쓰세요.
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
            const p = await invoke<string | null>('pick_folder', { prompt: '프로젝트를 저장할 폴더를 고르세요' });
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
        프로젝트마다 폴더 하나, 카드마다 마크다운 파일 하나로 저장됩니다. 이 폴더를 Obsidian 보관함으로 열 수 있어요. iCloud Drive 안의 폴더를 고르면 다른 맥과도 공유됩니다.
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
