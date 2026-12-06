// Google 드라이브 동기화.
// 드라이브의 "Cardboard" 폴더에 프로젝트마다 파일 하나(<이름>.cardboard.json)를 두고,
// 기기마다 바뀐 것을 합친다(합치는 규칙은 merge.ts). 지운 프로젝트 목록은 deleted.json에 적는다.
import { create } from 'zustand';
import { useApp } from '../store';
import type { ProjectBundle } from '../types';
import { safeFileName } from '../lib/markdown';
import { Drive, getToken, isSignedIn, type DriveFile } from './google';
import { mergeBundles, sameBundle } from './merge';

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'error' | 'needAuth';

export const useSync = create<{ status: SyncStatus; last: number | null; error: string | null }>(() => ({
  status: 'off',
  last: null,
  error: null,
}));

const PENDING_DELETE_KEY = 'cardboard.sync.pendingDeletes';

/** 이 기기에서 지운 프로젝트: 다음 동기화 때 다른 기기에서도 지워지게 기록 */
export function noteProjectDeleted(id: string) {
  const s = useApp.getState().settings;
  if (!s.syncEnabled) return;
  const list: string[] = JSON.parse(localStorage.getItem(PENDING_DELETE_KEY) ?? '[]');
  localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify([...new Set([...list, id])]));
  scheduleSync(1500);
}

let running: Promise<void> | null = null;

export function syncNow(interactive = false): Promise<void> {
  return (running ??= run(interactive).finally(() => (running = null)));
}

async function run(interactive: boolean) {
  const app = useApp.getState();
  const s = app.settings;
  if (!s.syncEnabled) return useSync.setState({ status: 'off' });
  useSync.setState({ status: 'syncing', error: null });
  try {
    const access = await getToken({ clientId: s.googleClientId ?? '', clientSecret: s.googleClientSecret }, interactive);
    if (!access) return useSync.setState({ status: 'needAuth' });
    const drive = new Drive(access);

    // 1) 드라이브의 Cardboard 폴더
    let root = (await drive.list("appProperties has { key='cardboard' and value='root' } and trashed=false"))[0];
    root ??= await drive.createFolder('Cardboard', { cardboard: 'root' });
    const files = await drive.list(`'${root.id}' in parents and trashed=false`);
    const remote = new Map<string, DriveFile>();
    for (const f of files) if (f.appProperties?.cardboard === 'project' && f.appProperties.projectId) remote.set(f.appProperties.projectId, f);

    // 2) 지운 프로젝트 목록 합치기
    const delFile = files.find((f) => f.appProperties?.cardboard === 'deleted');
    const deleted: Record<string, string> = delFile ? JSON.parse(await drive.download(delFile.id)) : {};
    const pending: string[] = JSON.parse(localStorage.getItem(PENDING_DELETE_KEY) ?? '[]');
    if (pending.length) {
      for (const id of pending) {
        deleted[id] = new Date().toISOString();
        const f = remote.get(id);
        if (f) await drive.trash(f.id);
        remote.delete(id);
      }
      await drive.upload({ name: 'deleted.json', parents: [root.id], appProperties: { cardboard: 'deleted' } }, JSON.stringify(deleted), delFile?.id);
      localStorage.setItem(PENDING_DELETE_KEY, '[]');
    }

    // 3) 프로젝트마다 합치기
    const local = new Map((await app.storage.list()).map((p) => [p.id, p]));
    let listChanged = false;
    for (const id of new Set([...local.keys(), ...remote.keys()])) {
      const r = remote.get(id);
      const l = local.get(id);
      if (deleted[id]) {
        if (l) {
          await app.storage.remove(id);
          if (useApp.getState().bundle?.project.id === id) useApp.setState({ bundle: null, activeTabId: null, selectedId: null });
          listChanged = true;
        }
        continue;
      }
      const meta = (b: ProjectBundle) => ({ name: `${safeFileName(b.project.name) || '프로젝트'}.cardboard.json`, appProperties: { cardboard: 'project', projectId: id, updatedAt: b.project.updatedAt } });
      if (r && !l) {
        const rb = JSON.parse(await drive.download(r.id)) as ProjectBundle;
        await app.storage.save(rb);
        listChanged = true;
      } else if (l && !r) {
        const lb = await loadLocal(id);
        if (lb) await drive.upload({ ...meta(lb), parents: [root.id] }, JSON.stringify(lb));
      } else if (l && r && r.appProperties?.updatedAt !== l.updatedAt) {
        const lb = await loadLocal(id);
        if (!lb) continue;
        const rb = JSON.parse(await drive.download(r.id)) as ProjectBundle;
        const merged = mergeBundles(lb, rb);
        if (!sameBundle(merged, lb)) {
          // 합치는 사이에 사용자가 이 프로젝트를 또 고쳤으면 이번엔 건너뛰고 다음 동기화 때 다시 합친다
          const open = useApp.getState().bundle;
          if (open?.project.id === id && open !== lb) continue;
          await app.storage.save(merged);
          if (open?.project.id === id) useApp.getState().replaceBundle(merged);
          listChanged = true;
        }
        if (!sameBundle(merged, rb)) await drive.upload(meta(merged), JSON.stringify(merged), r.id);
      }
    }
    if (listChanged) {
      await useApp.getState().refreshProjects();
      if (!useApp.getState().bundle) {
        const first = useApp.getState().projects[0];
        if (first) await useApp.getState().openProject(first.id);
      }
    }
    useSync.setState({ status: 'idle', last: Date.now(), error: null });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    useSync.setState({ status: /만료|로그인/.test(msg) && !isSignedIn() ? 'needAuth' : 'error', error: msg });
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
export function scheduleSync(ms = 5000) {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(false), ms);
}

/** 앱을 켤 때 한 번 부른다: 켜 둔 동안 자동으로 동기화 */
let started = false;
export function startAutoSync() {
  if (started) return;
  started = true;
  const kick = () => useApp.getState().settings.syncEnabled && syncNow(false);
  kick();
  setInterval(kick, 2 * 60 * 1000);
  window.addEventListener('focus', () => kick());
  // 내용을 고치면 몇 초 뒤 동기화
  let lastBundle = useApp.getState().bundle;
  useApp.subscribe((st) => {
    if (st.bundle !== lastBundle) {
      const sameProject = st.bundle && lastBundle && st.bundle.project.id === lastBundle.project.id;
      lastBundle = st.bundle;
      if (sameProject && st.settings.syncEnabled && useSync.getState().status !== 'syncing') scheduleSync(6000);
    }
  });
}
