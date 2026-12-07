// 맥 앱 저장소: 프로젝트마다 마크다운 폴더 하나 (기본 위치 ~/Documents/Cardboard).
// Obsidian으로 그 폴더를 그대로 열 수 있고, iCloud Drive나 Dropbox 폴더를 저장 위치로 골라도 된다.
import type { ProjectBundle, Project } from '../types';
import { TRASH_DAYS, type Storage, type TrashItem } from './storage';
import { bundleToFiles, filesToBundle } from './files';
import { safeFileName } from '../lib/markdown';
import { invoke } from '../platform';

export function createAppStorage(getRoot: () => Promise<string>): Storage & { dirOf(id: string): Promise<string | undefined> } {
  /** 프로젝트 id → 폴더 이름 */
  const dirs = new Map<string, string>();

  const scan = async () => {
    const root = await getRoot();
    const rows = await invoke<[string, string][]>('list_projects', { root });
    dirs.clear();
    const list: Project[] = [];
    for (const [dir, text] of rows) {
      try {
        const p = JSON.parse(text) as Project;
        dirs.set(p.id, dir);
        list.push(p);
      } catch {
        // 깨진 project.json은 건너뛴다
      }
    }
    return list;
  };

  /** 새 프로젝트 폴더 이름: 이름이 겹치면 (2), (3)… */
  const freeDir = (name: string) => {
    const base = safeFileName(name) || '프로젝트';
    const taken = new Set([...dirs.values()].map((d) => d.toLowerCase()));
    let d = base;
    for (let i = 2; taken.has(d.toLowerCase()); i++) d = `${base} (${i})`;
    return d;
  };

  return {
    async dirOf(id) {
      if (!dirs.has(id)) await scan();
      return dirs.get(id);
    },
    async list() {
      const ps = await scan();
      return ps
        .map((p) => ({ id: p.id, name: p.name, type: p.type, updatedAt: p.updatedAt, description: p.description, tabs: p.tabs.length, colors: p.categories.map((c) => c.color) }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async load(id) {
      const root = await getRoot();
      if (!dirs.has(id)) await scan();
      const dir = dirs.get(id);
      if (!dir) return null;
      return filesToBundle(await invoke<Record<string, string>>('read_project', { root, dir }));
    },
    async save(b: ProjectBundle) {
      const root = await getRoot();
      if (!dirs.size) await scan();
      let dir = dirs.get(b.project.id);
      const wanted = safeFileName(b.project.name) || '프로젝트';
      if (!dir) {
        dir = freeDir(b.project.name);
      } else if (dir !== wanted && !dir.startsWith(`${wanted} (`)) {
        // 프로젝트 이름을 바꾸면 폴더 이름도 따라 바꾼다(같은 이름 폴더가 이미 있으면 그대로)
        dir = await invoke<string>('rename_project_dir', { root, from: dir, to: freeDir(b.project.name) });
      }
      dirs.set(b.project.id, dir);
      await invoke('write_project', { root, dir, files: bundleToFiles(b), prune: true });
    },
    async remove(id) {
      const root = await getRoot();
      if (!dirs.has(id)) await scan();
      const dir = dirs.get(id);
      if (dir) await invoke('trash_project', { root, dir });
      dirs.delete(id);
    },
    async listTrash() {
      const root = await getRoot();
      const rows = await invoke<[string, number, string][]>('list_trash', { root });
      const out: TrashItem[] = [];
      for (const [key, stamp, text] of rows) {
        // 30일 넘은 것은 자동으로 완전히 삭제(맥 휴지통으로)
        if (stamp && Date.now() / 1000 - stamp > TRASH_DAYS * 86400) {
          await invoke('purge_project', { root, item: key });
          continue;
        }
        try {
          const p = JSON.parse(text) as Project;
          out.push({ key, id: p.id, name: p.name, type: p.type, deletedAt: new Date(stamp * 1000).toISOString() });
        } catch {
          // 깨진 항목은 건너뜀
        }
      }
      return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    },
    async restore(key) {
      const root = await getRoot();
      const dir = await invoke<string>('restore_project', { root, item: key });
      await scan();
      // 되돌린 폴더의 프로젝트 id
      for (const [id, d] of dirs) if (d === dir) return id;
      return null;
    },
    async purge(key) {
      const root = await getRoot();
      await invoke('purge_project', { root, item: key });
    },
  };
}
