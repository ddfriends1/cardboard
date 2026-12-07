// Cardboard 서버(Firebase, 무료 요금제) 연결: Google 로그인 + 카드 저장.
// - 웹: "Google로 로그인" 팝업.
// - 맥 앱: 앱 창 안에서는 구글 팝업이 뜨지 않으므로, 기본 브라우저에서 웹판의 로그인 페이지를 열고
//   로그인이 끝나면 그 결과를 앱이 http://127.0.0.1:포트 로 받아 같은 계정으로 로그인한다.
// 서버 구조: users/{내 계정}/projects/{프로젝트}  +  …/cards/{카드}  (자기 계정 것만 읽고 쓸 수 있게 보안 규칙으로 막음)
import { initializeApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, signInWithPopup, signInWithRedirect, signInWithCredential, signOut as fbSignOut,
  GoogleAuthProvider, browserLocalPersistence, indexedDBLocalPersistence, initializeAuth, type User,
} from 'firebase/auth';
import { getFirestore, collection, doc, getDoc, getDocs, writeBatch, setDoc, onSnapshot, type Firestore } from 'firebase/firestore';
import { FIREBASE_CONFIG, WEB_APP_URL } from './firebaseConfig';
import { isApp, invoke, openExternal } from '../platform';
import type { Card, ProjectBundle } from '../types';

export const cloudReady = !!FIREBASE_CONFIG.apiKey;

const app = cloudReady ? initializeApp(FIREBASE_CONFIG) : null;
// 맥 앱 창(WebKit)에서도 로그인 상태가 유지되도록 저장 방식을 지정
export const auth = app ? (isApp() ? initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] }) : getAuth(app)) : null;
const db: Firestore | null = app ? getFirestore(app) : null;

const LOOPBACK_PORT = 53682;

export function currentUser(): User | null {
  return auth?.currentUser ?? null;
}

export function onUser(fn: (u: User | null) => void): () => void {
  if (!auth) {
    fn(null);
    return () => {};
  }
  return onAuthStateChanged(auth, fn);
}

/** Google로 로그인 */
export async function signIn(): Promise<void> {
  if (!auth) throw new Error('서버 설정이 아직 없습니다.');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  if (isApp()) {
    // 브라우저에서 로그인 → 결과 토큰을 앱으로 돌려받음
    const waiting = invoke<string>('oauth_wait', { port: LOOPBACK_PORT });
    openExternal(`${WEB_APP_URL}?applogin=${LOOPBACK_PORT}`);
    const q = new URLSearchParams(await waiting);
    if (q.get('error')) throw new Error(q.get('error')!);
    const idToken = q.get('id_token');
    if (!idToken) throw new Error('로그인 결과를 받지 못했습니다. 다시 시도해 주세요.');
    await signInWithCredential(auth, GoogleAuthProvider.credential(idToken, q.get('access_token') ?? undefined));
    return;
  }
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') await signInWithRedirect(auth, provider);
    else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') throw new Error('로그인을 취소했습니다.');
    else throw e;
  }
}

export async function signOut() {
  if (auth) await fbSignOut(auth);
}

/**
 * 맥 앱 로그인을 돕는 웹 페이지(?applogin=포트 로 열렸을 때).
 * 여기서 Google 로그인을 하고, 결과 토큰을 앱(127.0.0.1)으로 넘긴다. 처리했으면 true.
 */
export async function handleAppLoginPage(): Promise<boolean> {
  const port = new URLSearchParams(location.search).get('applogin');
  if (!port || isApp() || !auth) return false;
  const root = document.getElementById('root')!;
  const render = (msg: string, button = false) => {
    root.innerHTML = `<div style="font-family:-apple-system,sans-serif;max-width:360px;margin:20vh auto;text-align:center;color:#1E1C19">
      <h2 style="font-size:20px;margin:0 0 10px">Cardboard 맥 앱 로그인</h2>
      <p style="color:#6A655C;line-height:1.6;margin:0 0 18px">${msg}</p>
      ${button ? '<button id="go" style="font-size:15px;padding:10px 20px;border-radius:9px;border:0;background:#1E1C19;color:#fff;cursor:pointer">Google로 로그인</button>' : ''}
    </div>`;
  };
  const go = async () => {
    try {
      const r = await signInWithPopup(auth!, new GoogleAuthProvider());
      const cred = GoogleAuthProvider.credentialFromResult(r);
      if (!cred?.idToken) throw new Error('로그인 정보가 비어 있습니다.');
      render('로그인되었습니다. 앱으로 돌아가는 중…');
      const q = new URLSearchParams({ id_token: cred.idToken, ...(cred.accessToken ? { access_token: cred.accessToken } : {}) });
      location.href = `http://127.0.0.1:${port}/done?${q}`;
    } catch (e) {
      render(`로그인하지 못했습니다: ${(e as Error).message}`, true);
      document.getElementById('go')!.onclick = go;
    }
  };
  render('아래 버튼을 눌러 Google 계정으로 로그인하면 앱이 자동으로 이어집니다.', true);
  document.getElementById('go')!.onclick = go;
  return true;
}

// ---------------- 저장 ----------------
const userCol = (uid: string, ...path: string[]) => collection(db!, 'users', uid, ...path);

export interface RemoteProject {
  id: string;
  updatedAt: string;
}

export async function listRemote(uid: string): Promise<RemoteProject[]> {
  const snap = await getDocs(userCol(uid, 'projects'));
  return snap.docs.map((d) => ({ id: d.id, updatedAt: (d.data().updatedAt as string) ?? '' }));
}

export async function loadRemote(uid: string, id: string): Promise<{ bundle: ProjectBundle; cardStamps: Map<string, string> } | null> {
  const p = await getDoc(doc(db!, 'users', uid, 'projects', id));
  if (!p.exists()) return null;
  const d = p.data();
  const cardsSnap = await getDocs(userCol(uid, 'projects', id, 'cards'));
  const cards: Record<string, Card> = {};
  const cardStamps = new Map<string, string>();
  for (const c of cardsSnap.docs) {
    try {
      cards[c.id] = JSON.parse(c.data().json);
      cardStamps.set(c.id, c.data().updatedAt);
    } catch {
      // 깨진 카드 문서는 건너뜀
    }
  }
  const bundle: ProjectBundle = {
    project: JSON.parse(d.project),
    canvases: JSON.parse(d.canvases),
    cards,
    ...(d.deleted ? { deleted: JSON.parse(d.deleted) } : {}),
  };
  return { bundle, cardStamps };
}

/** 프로젝트 올리기: 바뀐 카드만 쓰고, 서버에만 남은 카드는 지운다 */
export async function saveRemote(uid: string, b: ProjectBundle, cardStamps = new Map<string, string>()) {
  const id = b.project.id;
  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const c of Object.values(b.cards)) {
    if (cardStamps.get(c.id) === c.updatedAt) continue;
    ops.push((batch) => batch.set(doc(db!, 'users', uid, 'projects', id, 'cards', c.id), { json: JSON.stringify(c), updatedAt: c.updatedAt }));
  }
  for (const cid of cardStamps.keys()) if (!b.cards[cid]) ops.push((batch) => batch.delete(doc(db!, 'users', uid, 'projects', id, 'cards', cid)));
  // 한 번에 500개까지만 쓸 수 있어서 나눠 쓴다. 프로젝트 정보는 카드를 다 쓴 뒤 마지막에(다른 기기가 반쯤 올라간 상태를 읽지 않게)
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(db!);
    ops.slice(i, i + 450).forEach((op) => op(batch));
    await batch.commit();
  }
  await setDoc(doc(db!, 'users', uid, 'projects', id), {
    name: b.project.name,
    updatedAt: b.project.updatedAt,
    project: JSON.stringify(b.project),
    canvases: JSON.stringify(b.canvases),
    ...(b.deleted ? { deleted: JSON.stringify(b.deleted) } : {}),
  });
}

export async function deleteRemote(uid: string, id: string) {
  const cards = await getDocs(userCol(uid, 'projects', id, 'cards'));
  for (let i = 0; i < cards.docs.length; i += 450) {
    const batch = writeBatch(db!);
    cards.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  const batch = writeBatch(db!);
  batch.delete(doc(db!, 'users', uid, 'projects', id));
  await batch.commit();
}

/** 지운 프로젝트 목록(다른 기기에서도 지우기 위해) */
export async function getDeletedProjects(uid: string): Promise<Record<string, string>> {
  const d = await getDoc(doc(db!, 'users', uid, 'meta', 'deleted'));
  return d.exists() ? ((d.data().projects as Record<string, string>) ?? {}) : {};
}
export async function setDeletedProjects(uid: string, projects: Record<string, string>) {
  await setDoc(doc(db!, 'users', uid, 'meta', 'deleted'), { projects });
}

/** 다른 기기가 프로젝트를 바꾸면 알려 준다 */
export function watchRemote(uid: string, fn: (changed: RemoteProject[]) => void): () => void {
  return onSnapshot(userCol(uid, 'projects'), (snap) => {
    const changed = snap
      .docChanges()
      .filter((c) => !c.doc.metadata.hasPendingWrites)
      .map((c) => ({ id: c.doc.id, updatedAt: (c.doc.data().updatedAt as string) ?? '' }));
    if (changed.length) fn(changed);
  });
}
