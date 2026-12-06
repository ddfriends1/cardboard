// 설정 > 저장 위치(맥 앱) · Google 드라이브 동기화
import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { isApp, invoke, revealInFinder } from '../platform';
import { syncNow, useSync } from '../sync/sync';
import { googleConfig, isSignedIn, signOut } from '../sync/google';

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
        웹에서는 이 브라우저 안에 저장됩니다. 다른 기기와 함께 쓰려면 아래 Google 드라이브 동기화를 켜세요. 마크다운 폴더로 저장하려면 사이드바 아래 내보내기를 쓰세요.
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
  const settings = useApp((s) => s.settings);
  const set = useApp((s) => s.setSettings);
  const { status, last, error } = useSync();
  const cfg = googleConfig(settings);
  const builtIn = !settings.googleClientId && !!cfg.clientId;
  const [guide, setGuide] = useState(!cfg.clientId);
  const [, force] = useState(0);
  const app = isApp();
  const signedIn = isSignedIn();
  const origin = location.origin;

  return (
    <>
      <div className="form-grid">
        <label>{app ? '데스크톱 클라이언트 ID' : '클라이언트 ID'}</label>
        <input placeholder={builtIn ? '앱에 들어 있는 ID 사용 중 (바꾸려면 입력)' : '…apps.googleusercontent.com'} value={settings.googleClientId ?? ''} onChange={(e) => set({ googleClientId: e.target.value.trim() })} />
        {app && (
          <>
            <label>클라이언트 보안 비밀</label>
            <input type="password" placeholder={builtIn ? '앱에 들어 있는 값 사용 중' : 'GOCSPX-…'} value={settings.googleClientSecret ?? ''} onChange={(e) => set({ googleClientSecret: e.target.value.trim() })} />
          </>
        )}
        <label>상태</label>
        <div className="row wrap">
          {!settings.syncEnabled || !signedIn ? (
            <button
              className="btn primary"
              disabled={!cfg.clientId || (app && !cfg.clientSecret)}
              onClick={async () => {
                set({ syncEnabled: true });
                await syncNow(true);
                force((n) => n + 1);
              }}
            >
              Google 계정 연결
            </button>
          ) : (
            <>
              <button className="btn" disabled={status === 'syncing'} onClick={() => syncNow(true)}>
                {status === 'syncing' ? '동기화 중…' : '지금 동기화'}
              </button>
              <button
                className="btn ghost"
                onClick={() => {
                  signOut();
                  set({ syncEnabled: false });
                  useSync.setState({ status: 'off' });
                }}
              >
                연결 끊기
              </button>
            </>
          )}
          <span className="hint">
            {status === 'syncing' && '동기화 중…'}
            {status === 'idle' && last && `마지막 동기화 ${new Date(last).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`}
            {status === 'needAuth' && 'Google 로그인이 필요합니다.'}
            {status === 'off' && '꺼져 있음'}
          </span>
        </div>
        {error && (
          <>
            <span />
            <span className="error-text">{error}</span>
          </>
        )}
        <span />
        <span className="hint">
          드라이브의 "Cardboard" 폴더에 프로젝트마다 파일 하나로 저장되고, 켜 두면 2분마다·고친 직후·앱으로 돌아올 때 자동으로 맞춥니다. 두 기기에서 같은 카드를 고쳤으면 나중에 고친 쪽을 씁니다. 이 앱이 만든 파일 말고는 드라이브의 다른 파일을 보지 않습니다.
        </span>
      </div>
      <button className="text-btn left" onClick={() => setGuide((v) => !v)}>
        {guide ? '▾' : '▸'} 클라이언트 ID 만드는 법 (처음 한 번, 무료)
      </button>
      {guide && (
        <ol className="guide">
          <li>
            <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">
              Google Cloud 콘솔
            </a>
            에서 새 프로젝트를 만듭니다(이름 예: Cardboard).
          </li>
          <li>
            <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noreferrer">
              Google Drive API
            </a>
            를 "사용"으로 켭니다.
          </li>
          <li>
            <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noreferrer">
              Google 인증 플랫폼
            </a>
            에서 앱 이름·이메일을 넣고, 대상은 "외부"로 고른 뒤 "테스트 사용자"에 내 Google 계정을 추가합니다.
          </li>
          <li>
            <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">
              클라이언트
            </a>
            에서 "클라이언트 만들기"를 누르고 두 개를 만듭니다.
            <ul>
              <li>
                <b>웹 애플리케이션</b> (웹·아이폰·아이패드용): "승인된 JavaScript 원본"에 <code>{app ? 'https://(배포한 웹 주소)' : origin}</code>
                {app ? '' : ' (배포 주소도 함께)'}를 넣습니다.
              </li>
              <li>
                <b>데스크톱 앱</b> (맥 앱용): 만들면 나오는 클라이언트 ID와 보안 비밀을 맥 앱 설정에 넣습니다.
              </li>
            </ul>
          </li>
          <li>{app ? '데스크톱 클라이언트 ID와 보안 비밀' : '웹 클라이언트 ID'}를 위 칸에 붙여 넣고 "Google 계정 연결"을 누릅니다.</li>
        </ol>
      )}
    </>
  );
}
