// 계정 버튼: 로그인 안 했으면 누르는 즉시 Google 로그인, 했으면 계정 메뉴(동기화 상태·지금 맞추기·로그아웃).
import { useState } from 'react';
import { useSync, syncNow, startSignIn } from '../sync/sync';
import { signOut } from '../sync/cloud';
import { useApp } from '../store';
import { isApp } from '../platform';
import Icon from './Icon';

function Avatar({ size = 24 }: { size?: number }) {
  const { photo, name, email } = useSync();
  const [broken, setBroken] = useState(false);
  const letter = (name || email || '?').slice(0, 1).toUpperCase();
  return photo && !broken ? (
    <img className="avatar" src={photo} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
  ) : (
    <span className="avatar letter" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {letter}
    </span>
  );
}

function ago(t: number | null) {
  if (!t) return '';
  const s = (Date.now() - t) / 1000;
  return s < 60 ? '방금' : s < 3600 ? `${Math.floor(s / 60)}분 전` : `${Math.floor(s / 3600)}시간 전`;
}

/** compact = 사이드바 아래처럼 좁은 곳 */
export default function AccountButton({ compact = false, placement = 'down' }: { compact?: boolean; placement?: 'down' | 'up' }) {
  const { email, name, status, last, error, signingIn } = useSync();
  const [open, setOpen] = useState(false);
  const toast = useApp((s) => s.showToast);

  if (!email) {
    return (
      <button
        className={`account-btn signin ${compact ? 'compact' : ''}`}
        disabled={signingIn}
        title="Google로 로그인하면 모든 기기에서 이어서 쓸 수 있어요"
        onClick={async () => {
          const err = await startSignIn();
          if (err) toast(err);
        }}
      >
        <GoogleMark />
        <span>{signingIn ? (isApp() ? '브라우저에서 로그인 중…' : '로그인 중…') : compact ? '로그인' : 'Google로 로그인'}</span>
      </button>
    );
  }

  const dot = status === 'syncing' ? 'syncing' : status === 'error' ? 'error' : 'ok';
  return (
    <div className="account-wrap">
      <button className={`account-btn ${compact ? 'compact' : ''} ${open ? 'open' : ''}`} onClick={() => setOpen((v) => !v)} title={email}>
        <span className="account-avatar">
          <Avatar size={compact ? 22 : 24} />
          <i className={`account-dot ${dot}`} />
        </span>
        {!compact && <span className="account-name">{name || email}</span>}
      </button>
      {open && (
        <>
          <div className="menu-scrim" onMouseDown={() => setOpen(false)} />
          <div className={`menu account-menu ${placement === 'up' ? 'up' : ''}`}>
            <div className="account-head">
              <Avatar size={36} />
              <div className="account-who">
                <b>{name || email}</b>
                {name && <span>{email}</span>}
              </div>
            </div>
            <div className={`account-status ${dot}`}>
              <i />
              {status === 'syncing' ? '맞추는 중…' : status === 'error' ? error || '연결 안 됨' : `모든 기기와 맞춰짐${last ? ` · ${ago(last)}` : ''}`}
            </div>
            <div className="menu-sep" />
            <button className="menu-item" disabled={status === 'syncing'} onClick={() => syncNow()}>
              <Icon name="history" size={14} />
              <span className="menu-label">지금 맞추기</span>
            </button>
            <button
              className="menu-item"
              onClick={async () => {
                setOpen(false);
                await signOut();
                toast('로그아웃했습니다. 이 기기의 카드는 그대로 남아 있어요.');
              }}
            >
              <Icon name="x" size={14} />
              <span className="menu-label">로그아웃</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function GoogleMark({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="google-mark">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.9-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.2C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
