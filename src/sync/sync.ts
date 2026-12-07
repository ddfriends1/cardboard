// 기기 간 동기화: Google로 로그인하면 Cardboard 서버(Firebase)에 프로젝트를 올리고 받아서 맞춘다.
// 합치는 규칙은 merge.ts (카드마다 나중에 고친 쪽, 지운 카드는 되살리지 않음, 색인 겹침 정리).
// 다른 기기가 바꾸면 서버가 바로 알려 주므로 몇 초 안에 반영된다.
import { create } from 'zustand';
import { useApp } from '../store';
import type { ProjectBundle } from '../types';
import { mergeBundles, sameBundle } from './merge';
import {
  cloudReady, currentUser, onUser, listRemote, loadRemote, saveRemote, deleteRemote, getDeletedProjects, setDeletedProjects, watchRemote,
} from './cloud';

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'error';

export const useSync = create<{ status: SyncStatus; last: number | null; error: string | null; email: string | null; name: string | null; photo: string | null; signingIn: boolean }>(() => ({
  status: 'off',
  last: null,
  error: null,
  email: null,
  name: null,
  photo: null,
  signingIn: false,
}));

const PENDING_DELETE_KEY = 'cardboard.sync.pendingDeletes';
/** 프로젝트별로 마지막으로 서버와 맞춘 시각(updatedAt) — 같으면 받을 필요 없음 */
const SEEN_KEY = 'cardboard.sync.seen';
const seen = (): Record<string, string> => JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}');
const markSeen = (id: string, at: string) => localStorage.setItem(SEEN_KEY, JSON.stringify({ ...seen(), [id]: at }));

/** 이 기기에서 지운 프로젝트: 다음 동기화 때 서버와 다른 기기에서도 지운다 */
export function noteProjectDeleted(id: string) {
  if (!currentUser()) return;
  const list: string[] = JSON.parse(localStorage.getItem(PENDING_DELETE_KEY) ?? '[]');
  localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify([...new Set([...list, id])]));
  scheduleSync(800);
}

const PENDING_RESTORE_KEY = 'cardboard.sync.pendingRestores';
/** 휴지통에서 되돌린 프로젝트: 서버의 '지운 목록'에서 빼고 다시 올린다 */
export function noteProjectRestored(id: string) {
  const del: string[] = JSON.parse(localStorage.getItem(PENDING_DELETE_KEY) ?? '[]');
  localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify(del.filter((x) => x !== id)));
  if (!currentUser()) return;
  const list: string[] = JSON.parse(localStorage.getItem(PENDING_RESTORE_KEY) ?? '[]');
  localStorage.setItem(PENDING_RESTORE_KEY, JSON.stringify([...new Set([...list, id])]));
  scheduleSync(800);
}

let running: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = run().finally(() => {
    running = null;
    if (again) {
      again = false;
      scheduleSync(300);
    }
  });
  return running;
}

async function run() {
  const user = currentUser();
  if (!user) return useSync.setState({ status: 'off' });
  const uid = user.uid;
  useSync.setState({ status: 'syncing', error: null });
  try {
    const app = useApp.getState();

    // 1) 지운 프로젝트 반영
    const deleted = await getDeletedProjects(uid);
    const restored: string[] = JSON.parse(localStorage.getItem(PENDING_RESTORE_KEY) ?? '[]');
    if (restored.length) {
      for (const id of restored) delete deleted[id];
      await setDeletedProjects(uid, deleted);
      localStorage.setItem(PENDING_RESTORE_KEY, '[]');
    }
    const pending: string[] = JSON.parse(localStorage.getItem(PENDING_DELETE_KEY) ?? '[]');
    if (pending.length) {
      for (const id of pending) {
        deleted[id] = new Date().toISOString();
        await deleteRemote(uid, id);
      }
      await setDeletedProjects(uid, deleted);
      localStorage.setItem(PENDING_DELETE_KEY, '[]');
    }

    // 2) 프로젝트마다 맞추기
    const remote = new Map((await listRemote(uid)).map((r) => [r.id, r]));
    const local = new Map((await app.storage.list()).map((p) => [p.id, p]));
    let listChanged = false;
    for (const id of new Set([...local.keys(), ...remote.keys()])) {
      const r = remote.get(id);
      const l = local.get(id);
      if (deleted[id]) {
        if (l) {
          await app.storage.remove(id);
          if (useApp.getState().bundle?.project.id === id) useApp.setState({ bundle: null, activeTabId: null, selectedId: null, home: true });
          listChanged = true;
        }
        if (r) await deleteRemote(uid, id);
        continue;
      }
      if (r && !l) {
        const got = await loadRemote(uid, id);
        if (got) {
          await app.storage.save(got.bundle);
          markSeen(id, got.bundle.project.updatedAt);
          listChanged = true;
        }
      } else if (l && !r) {
        const lb = await loadLocal(id);
        if (lb) {
          await saveRemote(uid, lb);
          markSeen(id, lb.project.updatedAt);
        }
      } else if (l && r && r.updatedAt !== l.updatedAt) {
        const lb = await loadLocal(id);
        if (!lb) continue;
        if (r.updatedAt === seen()[id]) {
          // 서버는 그대로이고 이 기기만 바뀜 → 올리기만
          const got = await loadRemote(uid, id);
          await saveRemote(uid, lb, got?.cardStamps);
          markSeen(id, lb.project.updatedAt);
          continue;
        }
        const got = await loadRemote(uid, id);
        if (!got) continue;
        const merged = mergeBundles(lb, got.bundle);
        if (!sameBundle(merged, lb)) {
          // 합치는 사이에 이 프로젝트를 또 고쳤으면 이번엔 건너뛰고 곧 다시 맞춘다
          const open = useApp.getState().bundle;
          if (open?.project.id === id && open !== lb) {
            again = true;
            continue;
          }
          await app.storage.save(merged);
          if (open?.project.id === id) useApp.getState().replaceBundle(merged);
          listChanged = true;
        }
        if (!sameBundle(merged, got.bundle)) await saveRemote(uid, merged, got.cardStamps);
        markSeen(id, merged.project.updatedAt);
      }
    }
    if (listChanged) {
      await useApp.getState().refreshProjects();
    }
    useSync.setState({ status: 'idle', last: Date.now(), error: null });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    useSync.setState({ status: 'error', error: /offline|network|unavailable/i.test(msg) ? '인터넷 연결을 확인하세요. 연결되면 다시 맞춥니다.' : msg });
  }
}

/** 지금 열린 프로젝트는 화면의 최신 내용을, 아니면 저장된 것을 읽는다 */
async function loadLocal(id: string): Promise<ProjectBundle | null> {
  const app = useApp.getState();
  if (app.bundle?.project.id === id) {
    await app.flush();
    return useApp.getState().bundle;
  }
  return app.storage.load(id);
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function scheduleSync(ms = 3000) {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(), ms);
}

let started = false;
/** 앱을 켤 때 한 번: 로그인돼 있으면 자동으로 맞추고, 다른 기기의 변경을 지켜본다 */
export function startAutoSync() {
  if (started || !cloudReady) return;
  started = true;
  let unwatch: (() => void) | null = null;
  onUser((u) => {
    unwatch?.();
    unwatch = null;
    useSync.setState({ email: u?.email ?? null, name: u?.displayName ?? null, photo: u?.photoURL ?? null, status: u ? 'idle' : 'off' });
    if (!u) return;
    syncNow();
    // 다른 기기에서 바뀌면 바로 받아 오기
    unwatch = watchRemote(u.uid, (changed) => {
      const local = useApp.getState().projects;
      if (changed.some((c) => local.find((p) => p.id === c.id)?.updatedAt !== c.updatedAt)) scheduleSync(500);
    });
  });
  setInterval(() => currentUser() && syncNow(), 5 * 60 * 1000);
  window.addEventListener('focus', () => currentUser() && scheduleSync(300));
  window.addEventListener('online', () => currentUser() && scheduleSync(300));
  // 내용을 고치면 몇 초 뒤 올리기
  let lastBundle = useApp.getState().bundle;
  useApp.subscribe((st) => {
    if (st.bundle !== lastBundle) {
      const sameProject = st.bundle && lastBundle && st.bundle.project.id === lastBundle.project.id;
      lastBundle = st.bundle;
      if (sameProject && currentUser() && useSync.getState().status !== 'syncing') scheduleSync(3000);
    }
  });
}

/** 로그인 버튼: 바로 Google 로그인을 띄운다(설정 화면을 거치지 않음) */
export async function startSignIn(): Promise<string | null> {
  const { signIn } = await import('./cloud');
  useSync.setState({ signingIn: true });
  try {
    await signIn();
    return null;
  } catch (e) {
    return (e as Error).message;
  } finally {
    useSync.setState({ signingIn: false });
  }
}
