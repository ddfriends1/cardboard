// Google 로그인과 Google 드라이브 파일 다루기.
// - 웹: Google 로그인 창(Google Identity Services)으로 1시간짜리 열쇠(토큰)를 받는다.
// - 맥 앱: 기본 브라우저에서 로그인 → 앱이 http://127.0.0.1:포트 로 돌아오는 코드를 받아 토큰으로 바꾼다.
//   (새로고침 토큰을 받아 두므로 매번 로그인하지 않아도 된다)
// 권한은 drive.file: 이 앱이 만든 파일만 보고 고칠 수 있다(드라이브의 다른 파일은 못 봄).
import { isApp, invoke, openExternal } from '../platform';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_KEY = 'cardboard.google.token';
const REFRESH_KEY = 'cardboard.google.refresh';
const LOOPBACK_PORT = 53682;

interface Token {
  access: string;
  exp: number;
}

let token: Token | null = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null');
  } catch {
    return null;
  }
})();

const keep = (t: Token) => {
  token = t;
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(t));
};

export const isSignedIn = () => !!token && token.exp > Date.now() + 30_000 ? true : isApp() && !!localStorage.getItem(REFRESH_KEY);

export function signOut() {
  token = null;
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

// ---------- 웹: Google Identity Services ----------
interface Gis {
  accounts: { oauth2: { initTokenClient(o: { client_id: string; scope: string; callback: (r: { access_token?: string; expires_in?: number; error?: string }) => void; error_callback?: (e: { message?: string }) => void }): { requestAccessToken(o?: { prompt?: string }): void } } };
}
let gisLoading: Promise<Gis> | null = null;
function loadGis(): Promise<Gis> {
  return (gisLoading ??= new Promise((resolve, reject) => {
    const w = window as unknown as { google?: Gis };
    if (w.google?.accounts) return resolve(w.google);
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => resolve((window as unknown as { google: Gis }).google);
    s.onerror = () => reject(new Error('Google 로그인 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));
    document.head.appendChild(s);
  }));
}

async function webSignIn(clientId: string, interactive: boolean): Promise<string> {
  const g = await loadGis();
  return new Promise((resolve, reject) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error === 'access_denied' ? 'Google 로그인을 취소했습니다.' : `Google 로그인 실패: ${r.error ?? '알 수 없음'}`));
        keep({ access: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 });
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e.message?.includes('popup') ? '팝업이 막혔습니다. 브라우저에서 팝업을 허용해 주세요.' : `Google 로그인 실패: ${e.message ?? ''}`)),
    });
    client.requestAccessToken({ prompt: interactive ? 'consent' : '' });
  });
}

// ---------- 맥 앱: 브라우저 로그인 + PKCE ----------
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function tokenRequest(body: Record<string, string>): Promise<{ access_token?: string; expires_in?: number; refresh_token?: string; error?: string; error_description?: string }> {
  const text = await invoke<string>('http_post_form', { url: 'https://oauth2.googleapis.com/token', body: new URLSearchParams(body).toString() });
  return JSON.parse(text);
}

async function appSignIn(clientId: string, secret: string): Promise<string> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  const redirect = `http://127.0.0.1:${LOOPBACK_PORT}`;
  const url =
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE, code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent', state });
  const waiting = invoke<string>('oauth_wait', { port: LOOPBACK_PORT });
  openExternal(url);
  const q = new URLSearchParams(await waiting);
  if (q.get('error')) throw new Error(q.get('error') === 'access_denied' ? 'Google 로그인을 취소했습니다.' : `Google 로그인 실패: ${q.get('error')}`);
  if (q.get('state') !== state || !q.get('code')) throw new Error('Google 로그인 응답이 올바르지 않습니다. 다시 시도해 주세요.');
  const r = await tokenRequest({ client_id: clientId, client_secret: secret, code: q.get('code')!, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect });
  if (!r.access_token) throw new Error(`Google 토큰 받기 실패: ${r.error_description ?? r.error ?? ''}`);
  if (r.refresh_token) localStorage.setItem(REFRESH_KEY, r.refresh_token);
  keep({ access: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 });
  return r.access_token;
}

async function appRefresh(clientId: string, secret: string): Promise<string | null> {
  const refresh = localStorage.getItem(REFRESH_KEY);
  if (!refresh) return null;
  const r = await tokenRequest({ client_id: clientId, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' });
  if (!r.access_token) {
    if (r.error === 'invalid_grant') localStorage.removeItem(REFRESH_KEY);
    return null;
  }
  keep({ access: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 });
  return r.access_token;
}

export interface GoogleConfig {
  clientId: string;
  clientSecret?: string;
}

/** 열쇠 얻기. interactive=false면 로그인 창 없이 되는 경우에만(만료 시 null) */
export async function getToken(cfg: GoogleConfig, interactive: boolean): Promise<string | null> {
  if (token && token.exp > Date.now() + 30_000) return token.access;
  if (!cfg.clientId) throw new Error('설정에서 Google 클라이언트 ID를 먼저 넣어 주세요.');
  if (isApp()) {
    if (!cfg.clientSecret) throw new Error('맥 앱은 데스크톱 클라이언트의 "클라이언트 보안 비밀"도 필요합니다.');
    const t = await appRefresh(cfg.clientId, cfg.clientSecret);
    if (t) return t;
    return interactive ? appSignIn(cfg.clientId, cfg.clientSecret) : null;
  }
  return interactive ? webSignIn(cfg.clientId, true) : null;
}

// ---------- 드라이브 ----------
export interface DriveFile {
  id: string;
  name: string;
  modifiedTime?: string;
  appProperties?: Record<string, string>;
}

export class Drive {
  constructor(private access: string) {}

  private async req(url: string, init: RequestInit = {}): Promise<Response> {
    const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${this.access}`, ...(init.headers ?? {}) } });
    if (r.status === 401) {
      token = null;
      sessionStorage.removeItem(TOKEN_KEY);
      throw new Error('Google 로그인이 만료되었습니다. 다시 연결해 주세요.');
    }
    if (!r.ok) throw new Error(`Google 드라이브 오류 (${r.status}): ${(await r.text()).slice(0, 200)}`);
    return r;
  }

  async list(q: string): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let page = '';
    do {
      const u = new URL('https://www.googleapis.com/drive/v3/files');
      u.searchParams.set('q', q);
      u.searchParams.set('fields', 'nextPageToken,files(id,name,modifiedTime,appProperties)');
      u.searchParams.set('pageSize', '1000');
      u.searchParams.set('spaces', 'drive');
      if (page) u.searchParams.set('pageToken', page);
      const j = await (await this.req(u.toString())).json();
      out.push(...j.files);
      page = j.nextPageToken ?? '';
    } while (page);
    return out;
  }

  async createFolder(name: string, appProperties: Record<string, string>): Promise<DriveFile> {
    const r = await this.req('https://www.googleapis.com/drive/v3/files?fields=id,name,appProperties', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', appProperties }),
    });
    return r.json();
  }

  async download(id: string): Promise<string> {
    return (await this.req(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).text();
  }

  /** 새로 올리기(id 없음) 또는 덮어쓰기 */
  async upload(meta: { name: string; parents?: string[]; appProperties?: Record<string, string> }, content: string, id?: string): Promise<DriveFile> {
    const boundary = 'cardboard' + Math.random().toString(36).slice(2);
    const m = id ? { name: meta.name, appProperties: meta.appProperties } : { ...meta, mimeType: 'application/json' };
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(m)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`;
    const url = id
      ? `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=multipart&fields=id,name,modifiedTime,appProperties`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,appProperties';
    const r = await this.req(url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
    return r.json();
  }

  async trash(id: string) {
    await this.req(`https://www.googleapis.com/drive/v3/files/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
  }
}

/**
 * 미리 넣어 둔 클라이언트 ID(설정 칸을 비워 두면 이것을 쓴다).
 * - 웹: 배포할 때 넣는 VITE_GOOGLE_WEB_CLIENT_ID (클라이언트 ID는 공개돼도 되는 값)
 * - 맥 앱: 이 컴퓨터의 .env.local 에만 두는 VITE_GOOGLE_DESKTOP_CLIENT_ID / _SECRET (저장소에 올리지 않음)
 */
export function googleConfig(s: { googleClientId?: string; googleClientSecret?: string }): GoogleConfig {
  const env = import.meta.env;
  if (isApp()) {
    return {
      clientId: s.googleClientId || env.VITE_GOOGLE_DESKTOP_CLIENT_ID || '',
      clientSecret: s.googleClientSecret || env.VITE_GOOGLE_DESKTOP_CLIENT_SECRET || '',
    };
  }
  return { clientId: s.googleClientId || env.VITE_GOOGLE_WEB_CLIENT_ID || '' };
}
