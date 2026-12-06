// 저장소. 지금은 브라우저 안(IndexedDB)에 저장하고,
// "폴더로 내보내기/불러오기"로 Obsidian 호환 마크다운 폴더를 만든다.
// 맥/iOS 앱(Tauri)과 Google 드라이브 동기화는 같은 Storage 모양으로 갈아끼운다.

import type { ProjectBundle } from '../types';
import { safeFileName } from '../lib/markdown';
import { bundleToFiles, filesToBundle, type FileMap } from './files';
import { isApp, invoke } from '../platform';

export interface Storage {
  list(): Promise<{ id: string; name: string; type: string; updatedAt: string }[]>;
  load(id: string): Promise<ProjectBundle | null>;
  save(bundle: ProjectBundle): Promise<void>;
  remove(id: string): Promise<void>;
}

const DB_NAME = 'cardboard';
const STORE = 'projects';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export const browserStorage: Storage = {
  async list() {
    const all = (await tx('readonly', (s) => s.getAll())) as ProjectBundle[];
    return all
      .map((b) => ({ id: b.project.id, name: b.project.name, type: b.project.type, updatedAt: b.project.updatedAt }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  async load(id) {
    return ((await tx('readonly', (s) => s.get(id))) as ProjectBundle | undefined) ?? null;
  },
  async save(bundle) {
    await tx('readwrite', (s) => s.put(structuredClone(bundle), bundle.project.id));
  },
  async remove(id) {
    await tx('readwrite', (s) => s.delete(id));
  },
};

// ---------- 마크다운 폴더 내보내기 / 불러오기 (File System Access API, 크롬·엣지) ----------

type DirHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
};
declare global {
  interface Window {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirHandle>;
  }
}

export const canUseFolders = () => isApp() || typeof window.showDirectoryPicker === 'function';

async function writeText(dir: FileSystemDirectoryHandle, name: string, text: string) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(text);
  await w.close();
}

/** 폴더(브라우저): 파일 묶음을 하위 폴더까지 만들어 쓴다 */
async function writeFiles(root: FileSystemDirectoryHandle, files: FileMap) {
  for (const [path, text] of Object.entries(files)) {
    const parts = path.split('/');
    let dir = root;
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
    await writeText(dir, parts[parts.length - 1], text);
  }
}

async function readFiles(root: DirHandle, prefix = ''): Promise<FileMap> {
  const out: FileMap = {};
  for await (const h of root.values()) {
    const path = prefix + h.name;
    if (h.kind === 'directory') {
      if (prefix === '' && h.name !== '.cardboard' && h.name !== 'cards') continue;
      Object.assign(out, await readFiles(h as DirHandle, path + '/'));
    } else if (/\.(md|json)$/.test(h.name)) {
      out[path] = await (await (h as FileSystemFileHandle).getFile()).text();
    }
  }
  return out;
}

export async function exportToFolder(bundle: ProjectBundle): Promise<string> {
  if (isApp()) {
    const root = await invoke<string | null>('pick_folder', { prompt: '프로젝트 폴더를 만들 곳을 고르세요' });
    if (!root) throw Object.assign(new Error('취소'), { name: 'AbortError' });
    const dir = safeFileName(bundle.project.name) || '프로젝트';
    await invoke('write_project', { root: root.replace(/\/$/, ''), dir, files: bundleToFiles(bundle), prune: false });
    return dir;
  }
  const parent = await window.showDirectoryPicker!({ mode: 'readwrite' });
  const root = await parent.getDirectoryHandle(safeFileName(bundle.project.name) || '프로젝트', { create: true });
  await writeFiles(root, bundleToFiles(bundle));
  return root.name;
}

export async function importFromFolder(): Promise<ProjectBundle> {
  if (isApp()) {
    const picked = await invoke<string | null>('pick_folder', { prompt: 'Cardboard 프로젝트 폴더를 고르세요' });
    if (!picked) throw Object.assign(new Error('취소'), { name: 'AbortError' });
    const path = picked.replace(/\/$/, '');
    const cut = path.lastIndexOf('/');
    const b = filesToBundle(await invoke<FileMap>('read_project', { root: path.slice(0, cut), dir: path.slice(cut + 1) }));
    if (!b) throw new Error('Cardboard 프로젝트 폴더가 아닙니다(.cardboard/project.json이 없음).');
    return b;
  }
  const root = await window.showDirectoryPicker!({ mode: 'read' });
  const b = filesToBundle(await readFiles(root));
  if (!b) throw new Error('Cardboard 프로젝트 폴더가 아닙니다(.cardboard/project.json이 없음).');
  return b;
}
