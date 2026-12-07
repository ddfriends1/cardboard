// 설정 > 저장 위치(맥 앱) · Google 계정으로 기기 간 동기화
import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { isApp, invoke, revealInFinder } from '../platform';
import { syncNow, useSync } from '../sync/sync';
import { cloudReady, signIn, signOut } from '../sync/cloud';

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

export function SyncSettingsSection() {
  const { status, last, error, email, name } = useSync();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!cloudReady) return <p className="hint">서버 연결을 준비하는 중입니다.</p>;
  const signedIn = !!email;
  return (
    <div className="account">
      {signedIn ? (
        <>
          <div className="account-row">
            <div className="account-who">
              <b>{name || email}</b>
              {name && <span className="hint">{email}</span>}
            </div>
            <button className="btn" disabled={status === 'syncing'} onClick={() => syncNow()}>
              {status === 'syncing' ? '맞추는 중…' : '지금 맞추기'}
            </button>
            <button className="btn ghost" onClick={() => signOut()}>
              로그아웃
            </button>
          </div>
          <span className="hint">
            {status === 'idle' && last ? `마지막으로 맞춘 시각 ${new Date(last).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} · ` : ''}
            같은 Google 계정으로 로그인한 모든 기기(맥 앱·아이폰·아이패드·웹)에서 카드가 자동으로 맞춰집니다.
          </span>
          {error && <span className="error-text">{error}</span>}
        </>
      ) : (
        <>
          <button
            className="btn google"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                await signIn();
              } catch (e) {
                setErr((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <GoogleMark /> {busy ? (isApp() ? '브라우저에서 로그인을 마쳐 주세요…' : '로그인 중…') : 'Google로 로그인'}
          </button>
          <span className="hint">로그인하면 이 기기의 프로젝트가 Cardboard 서버에 보관되고, 다른 기기에서 같은 계정으로 로그인하면 그대로 불러옵니다.</span>
          {err && <span className="error-text">{err}</span>}
        </>
      )}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.9-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.2C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
