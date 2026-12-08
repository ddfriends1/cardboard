// 앱 상태와 모든 조작. 화면 컴포넌트는 여기의 함수만 부른다.
import { create } from 'zustand';
import type {
  Card, Category, CategorySeed, Edge, EdgeKind, EdgeLook, Group, ProjectBundle, ProjectType, Settings, Tab,
} from './types';
import { uid, now } from './lib/id';
import { seedCategories, PROJECT_TYPES, AI_CATEGORY_ID, DEFAULT_FIELDS } from './data/projectTypes';
import { browserStorage, type Storage, type ProjectSummary } from './storage/storage';
import { createAppStorage } from './storage/appStorage';
import { isApp, invoke } from './platform';

export type View = 'canvas' | 'graph' | 'timeline' | 'board' | 'flashcards';
export type Tool = { kind: 'select' } | { kind: 'hand' } | { kind: 'place'; categoryId: string };

export const SYSTEM_FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

const SETTINGS_KEY = 'cardboard.settings';
const LIBRARY_KEY = 'cardboard.categoryLibrary';

export const DEFAULT_LOOKS: Record<EdgeKind, EdgeLook> = {
  link: { path: 'auto', width: 1.5, start: 'none', end: 'none', dash: 'solid' },
  conversation: { path: 'auto', width: 1.5, start: 'none', end: 'arrow', dash: 'solid' },
};

const DEFAULT_SETTINGS: Settings = {
  mode: 'api',
  apiKey: '',
  model: 'claude-opus-5-5',
  effort: 'low',
  themeId: 'paper',
  fontFamily: SYSTEM_FONT,
  fontSize: 14,
  edgeDefaults: DEFAULT_LOOKS,
  contextScope: 'linked',
  cliModel: '',
};

function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    return { ...DEFAULT_SETTINGS, ...s, edgeDefaults: { ...DEFAULT_LOOKS, ...(s.edgeDefaults ?? {}) } };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadLibrary(): CategorySeed[] {
  try {
    return JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export const CARD_W = 248;
const HISTORY_GAP_MS = 5 * 60 * 1000;
const HISTORY_MAX = 30;

interface State {
  storage: Storage;
  settings: Settings;
  library: CategorySeed[];
  projects: ProjectSummary[];
  /** 홈(메인) 화면을 보고 있는지 */
  home: boolean;
  bundle: ProjectBundle | null;
  activeTabId: string | null;
  selectedId: string | null;
  selectedEdgeId: string | null;
  multiSelected: string[];
  editingId: string | null;
  tool: Tool;
  view: View;
  streaming: Record<string, boolean>;
  errors: Record<string, string>;
  focus: { cardId: string; nonce: number } | null;
  toast: string | null;

  init(): Promise<void>;
  /** 홈(메인) 화면으로 */
  goHome(): Promise<void>;
  /** 예약된 저장을 지금 바로 */
  flush(): Promise<void>;
  /** 맥 앱의 저장 폴더 경로 */
  dataRoot(): Promise<string>;
  /** 동기화로 합쳐진 내용을 지금 열린 프로젝트에 반영 */
  replaceBundle(b: ProjectBundle): void;
  refreshProjects(): Promise<void>;
  /** 되돌리기 / 다시 하기 (성공하면 true) */
  undo(): boolean;
  redo(): boolean;
  canUndo: boolean;
  canRedo: boolean;
  setSettings(p: Partial<Settings>): void;
  setView(v: View): void;
  setTool(t: Tool): void;
  showToast(msg: string): void;

  createProject(name: string, type: ProjectType, extra?: CategorySeed[]): Promise<void>;
  openProject(id: string): Promise<void>;
  importBundle(b: ProjectBundle): Promise<void>;
  deleteProject(id: string): Promise<void>;
  renameProject(name: string): void;

  addTab(name: string): void;
  renameTab(id: string, name: string): void;
  updateTab(id: string, patch: { name?: string; description?: string }): void;
  updateProjectInfo(patch: { name?: string; description?: string }): void;
  /** 열려 있지 않은 프로젝트도 이름·설명 바꾸기 */
  editProjectInfo(id: string, patch: { name?: string; description?: string }): Promise<void>;
  removeTab(id: string): void;
  moveTab(from: number, to: number): void;
  setActiveTab(id: string): void;

  createCard(opts: { categoryId?: string; x: number; y: number; tabId?: string; patch?: Partial<Card> }): string;
  updateCard(id: string, patch: Partial<Card>): void;
  restoreVersion(id: string, at: string): void;
  deleteCard(id: string): void;
  removeFromTab(cardId: string, tabId: string): void;
  placeCard(cardId: string, tabId: string, x: number, y: number): void;
  duplicateCard(id: string): string | null;
  moveMany(tabId: string, cards: { id: string; x: number; y: number }[]): void;
  resizeCard(tabId: string, cardId: string, r: { x: number; y: number; w: number; h: number }): void;

  addEdge(tabId: string, source: string, target: string, kind: EdgeKind, note?: string): void;
  setEdgeNote(tabId: string, id: string, note: string): void;
  updateEdge(tabId: string, id: string, look: Partial<EdgeLook> | undefined): void;
  removeEdge(tabId: string, edgeId: string): void;
  /** 선 끝 위치·가운데 위치 바꾸기 (undefined면 자동으로 되돌림) */
  setEdgeGeometry(tabId: string, id: string, patch: Partial<Pick<Edge, 'ends' | 'bend'>>): void;

  addGroup(tabId: string, g: Omit<Group, 'id'>): void;
  updateGroup(tabId: string, id: string, p: Partial<Group>): void;
  removeGroup(tabId: string, id: string): void;

  addCategory(c: CategorySeed): void;
  updateCategory(id: string, p: Partial<Category>): string | null;
  removeCategory(id: string): void;
  saveToLibrary(id: string): void;
  removeFromLibrary(prefix: string): void;

  select(id: string | null): void;
  selectEdge(id: string | null): void;
  setMultiSelected(ids: string[]): void;
  /** 여러 선 선택 (모두 선택 등) */
  multiEdges: string[];
  setMultiEdges(ids: string[]): void;
  setEditing(id: string | null): void;
  focusCard(id: string): void;
  setStreaming(id: string, on: boolean): void;
  setError(id: string, msg: string | null): void;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 카드 색인을 새로 붙이고, 다른 카드 본문의 [[옛 색인]] 링크도 새 색인으로 고친다 */
function reindexCard(b: ProjectBundle, card: Card, newIndex: string) {
  const old = card.index;
  if (old === newIndex) return;
  card.aliases = [...new Set([...card.aliases, old])].filter((a) => a !== newIndex);
  card.index = newIndex;
  const re = new RegExp(`\\[\\[${escapeRe(old)}(\\|[^\\]]*)?\\]\\]`, 'g');
  for (const c of Object.values(b.cards)) {
    c.body = c.body.replace(re, (_m, label) => `[[${newIndex}${label ?? ''}]]`);
    if (c.fullAnswer) c.fullAnswer = c.fullAnswer.replace(re, (_m, label) => `[[${newIndex}${label ?? ''}]]`);
  }
}

/** 예전 버전 데이터 고치기 */
function migrate(b: ProjectBundle) {
  for (const c of b.project.categories) {
    if (c.name === '줄글') c.name = '메모';
    // 기본 카테고리에 새로 생긴 기본 속성(예: 캐릭터의 '이름')을 예전 프로젝트에도 채운다
    const defaults = c.builtin ? (PROJECT_TYPES[b.project.type]?.categories.find((x) => x.prefix === c.prefix)?.fields ?? DEFAULT_FIELDS[c.prefix]) : undefined;
    if (defaults && defaults.some((f) => !c.fields.includes(f))) c.fields = [...defaults, ...c.fields.filter((f) => !defaults.includes(f))];
  }
  // 카드에도 카테고리 속성 칸이 빠짐없이 있도록
  for (const card of Object.values(b.cards)) {
    const cat = b.project.categories.find((x) => x.id === card.categoryId);
    if (cat && cat.fields.some((f) => !(f in card.fields)))
      card.fields = { ...Object.fromEntries(cat.fields.map((f) => [f, card.fields[f] ?? ''])), ...card.fields };
  }
}

export const useApp = create<State>((set, get) => {
  /** bundle을 바꾸고 자동 저장 예약 */
  const mutate = (fn: (b: ProjectBundle) => void) => {
    const b = get().bundle;
    if (!b) return;
    const next = structuredClone(b);
    fn(next);
    next.project.updatedAt = now();
    // 되돌리기 기록: 짧은 시간에 이어진 변경(글자 입력 등)은 한 번으로 묶는다
    const t = Date.now();
    if (t - lastPush > 700) {
      past.push(b);
      if (past.length > 100) past.shift();
    }
    lastPush = t;
    future = [];
    set({ bundle: next, canUndo: true, canRedo: false });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const cur = get().bundle;
      if (cur) get().storage.save(cur).then(refreshList);
    }, 400);
  };

  /** 되돌리기(⌘Z)·다시 하기(⇧⌘Z) 기록 — 지금 열린 프로젝트에 대해서만 */
  let past: ProjectBundle[] = [];
  let future: ProjectBundle[] = [];
  let lastPush = 0;
  const resetHistory = () => {
    past = [];
    future = [];
    lastPush = 0;
  };
  const scheduleSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const cur = get().bundle;
      if (cur) get().storage.save(cur).then(refreshList);
    }, 400);
  };

  const refreshList = async () => set({ projects: await get().storage.list() });

  const nextIndex = (b: ProjectBundle, prefix: string): string => {
    const n = (b.project.counters[prefix] ?? 0) + 1;
    b.project.counters[prefix] = n;
    return `${prefix}-${String(n).padStart(3, '0')}`;
  };

  const openBundle = (b: ProjectBundle) => {
    migrate(b);
    resetHistory();
    set({
      home: false,
      bundle: b, activeTabId: b.project.tabs[0]?.id ?? null, selectedId: null, selectedEdgeId: null,
      multiSelected: [], multiEdges: [], editingId: null, view: 'canvas', tool: { kind: 'select' },
    });
    localStorage.setItem('cardboard.lastProject', b.project.id);
  };

  // 맥 앱은 마크다운 폴더에, 웹은 브라우저 안(IndexedDB)에 저장한다
  let defaultDir: Promise<string> | null = null;
  const appRoot = async () => get().settings.dataDir || (await (defaultDir ??= invoke<string>('default_data_dir')));
  const storage: Storage = isApp() ? createAppStorage(appRoot) : browserStorage;

  /** 맥 앱을 처음 폴더 저장으로 연 날: 예전에 앱 안(IndexedDB)에 저장된 프로젝트를 폴더로 옮긴다 */
  const migrateToFiles = async () => {
    if (!isApp() || localStorage.getItem('cardboard.migratedToFiles')) return;
    try {
      const have = new Set((await storage.list()).map((p) => p.id));
      for (const p of await browserStorage.list()) {
        if (have.has(p.id)) continue;
        const b = await browserStorage.load(p.id);
        if (b) await storage.save(b);
      }
      localStorage.setItem('cardboard.migratedToFiles', '1');
    } catch (e) {
      console.error('[Cardboard] 폴더로 옮기기 실패', e);
    }
  };

  return {
    storage,
    settings: loadSettings(),
    library: loadLibrary(),
    projects: [],
    home: true,
    canUndo: false,
    canRedo: false,
    bundle: null,
    activeTabId: null,
    selectedId: null,
    selectedEdgeId: null,
    multiSelected: [],
    multiEdges: [],
    editingId: null,
    tool: { kind: 'select' },
    view: 'canvas',
    streaming: {},
    errors: {},
    focus: null,
    toast: null,

    async init() {
      await migrateToFiles();
      // 앱을 켜면 홈(메인) 화면부터. 프로젝트는 홈에서 고른다.
      await refreshList();
      set({ home: true });
    },
    async goHome() {
      await get().flush();
      set({ home: true, selectedId: null, selectedEdgeId: null, editingId: null, multiSelected: [], multiEdges: [] });
      await refreshList();
    },

    setSettings(p) {
      const prev = get().settings;
      const settings = { ...prev, ...p };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      set({ settings });
      // 저장 위치를 바꾸면 새 위치의 프로젝트 목록을 다시 읽는다
      if (p.dataDir !== undefined && p.dataDir !== prev.dataDir) {
        set({ bundle: null, activeTabId: null, selectedId: null });
        get().init();
      }
    },
    async flush() {
      clearTimeout(saveTimer);
      const cur = get().bundle;
      if (cur) await get().storage.save(cur);
    },
    dataRoot: () => (isApp() ? appRoot() : Promise.resolve('')),
    replaceBundle(b) {
      migrate(b);
      resetHistory();
      const s = get();
      const tabOk = b.project.tabs.some((t) => t.id === s.activeTabId);
      set({
        canUndo: false,
        canRedo: false,
        bundle: b,
        activeTabId: tabOk ? s.activeTabId : (b.project.tabs[0]?.id ?? null),
        selectedId: s.selectedId && b.cards[s.selectedId] ? s.selectedId : null,
        editingId: s.editingId && b.cards[s.editingId] ? s.editingId : null,
        multiSelected: s.multiSelected.filter((id) => b.cards[id]),
      });
    },
    refreshProjects: () => refreshList(),
    undo() {
      const cur = get().bundle;
      const prev = past.pop();
      if (!cur || !prev) return false;
      future.push(cur);
      lastPush = 0;
      const b = { ...prev, project: { ...prev.project, updatedAt: now() } };
      set({ bundle: b, canUndo: past.length > 0, canRedo: true, selectedId: get().selectedId && b.cards[get().selectedId!] ? get().selectedId : null, editingId: null });
      scheduleSave();
      return true;
    },
    redo() {
      const cur = get().bundle;
      const nxt = future.pop();
      if (!cur || !nxt) return false;
      past.push(cur);
      lastPush = 0;
      const b = { ...nxt, project: { ...nxt.project, updatedAt: now() } };
      set({ bundle: b, canUndo: true, canRedo: future.length > 0, selectedId: get().selectedId && b.cards[get().selectedId!] ? get().selectedId : null, editingId: null });
      scheduleSave();
      return true;
    },
    setView: (view) => set({ view, selectedEdgeId: null }),
    setTool: (tool) => set({ tool }),
    showToast(msg) {
      set({ toast: msg });
      setTimeout(() => get().toast === msg && set({ toast: null }), 3200);
    },

    async createProject(name, type, extra = []) {
      const tabs: Tab[] = PROJECT_TYPES[type].tabs.map((n) => ({ id: uid('tab'), name: n }));
      const categories = seedCategories(type);
      for (const e of extra) if (!categories.some((c) => c.prefix === e.prefix)) categories.splice(categories.length - 1, 0, { ...e, id: uid('cat'), builtin: false });
      const b: ProjectBundle = {
        project: { id: uid('prj'), name, type, categories, tabs, counters: {}, createdAt: now(), updatedAt: now() },
        cards: {},
        canvases: Object.fromEntries(tabs.map((t) => [t.id, { placements: [], edges: [] }])),
      };
      await get().storage.save(b);
      await refreshList();
      openBundle(b);
    },
    async openProject(id) {
      const b = await get().storage.load(id);
      if (b) openBundle(b);
    },
    async importBundle(b) {
      await get().storage.save(b);
      await refreshList();
      openBundle(b);
    },
    async deleteProject(id) {
      await get().storage.remove(id);
      await refreshList();
      if (get().bundle?.project.id === id) set({ bundle: null, activeTabId: null, selectedId: null, home: true });
    },
    renameProject: (name) => mutate((b) => void (b.project.name = name)),

    addTab(name) {
      const id = uid('tab');
      mutate((b) => {
        b.project.tabs.push({ id, name });
        b.canvases[id] = { placements: [], edges: [] };
      });
      set({ activeTabId: id, view: 'canvas' });
    },
    renameTab: (id, name) => mutate((b) => void (b.project.tabs.find((t) => t.id === id)!.name = name)),
    updateTab: (id, patch) =>
      mutate((b) => {
        const tab = b.project.tabs.find((t) => t.id === id);
        if (!tab) return;
        if (patch.name !== undefined && patch.name.trim()) tab.name = patch.name.trim();
        if (patch.description !== undefined) tab.description = patch.description.trim() || undefined;
      }),
    async editProjectInfo(id, patch) {
      if (get().bundle?.project.id === id) {
        get().updateProjectInfo(patch);
        await get().flush();
      } else {
        const b = await get().storage.load(id);
        if (!b) return;
        if (patch.name !== undefined && patch.name.trim()) b.project.name = patch.name.trim();
        if (patch.description !== undefined) b.project.description = patch.description.trim() || undefined;
        b.project.updatedAt = now();
        await get().storage.save(b);
      }
      await refreshList();
    },
    updateProjectInfo: (patch) =>
      mutate((b) => {
        if (patch.name !== undefined && patch.name.trim()) b.project.name = patch.name.trim();
        if (patch.description !== undefined) b.project.description = patch.description.trim() || undefined;
      }),
    removeTab(id) {
      const b = get().bundle;
      if (!b || b.project.tabs.length <= 1) return;
      mutate((nb) => {
        nb.project.tabs = nb.project.tabs.filter((t) => t.id !== id);
        delete nb.canvases[id];
      });
      if (get().activeTabId === id) set({ activeTabId: get().bundle!.project.tabs[0].id });
    },
    moveTab: (from, to) =>
      mutate((b) => {
        const [t] = b.project.tabs.splice(from, 1);
        b.project.tabs.splice(to, 0, t);
      }),
    setActiveTab: (id) => set({ activeTabId: id, selectedId: null, selectedEdgeId: null, multiSelected: [], multiEdges: [], editingId: null, view: 'canvas' }),

    createCard({ categoryId, x, y, tabId, patch }) {
      const id = uid('c');
      mutate((b) => {
        const cat = b.project.categories.find((c) => c.id === categoryId) ?? b.project.categories[0];
        b.cards[id] = {
          id,
          index: nextIndex(b, cat.prefix),
          aliases: [],
          title: '',
          categoryId: cat.id,
          body: '',
          fields: Object.fromEntries(cat.fields.map((f) => [f, ''])),
          author: 'user',
          sendToClaude: false,
          createdAt: now(),
          updatedAt: now(),
          ...patch,
        };
        const t = tabId ?? get().activeTabId;
        if (t && b.canvases[t]) b.canvases[t].placements.push({ cardId: id, x, y });
      });
      return id;
    },

    updateCard(id, patch) {
      // 실제로 바뀌는 값이 없으면 아무것도 하지 않는다(편집기가 같은 내용을 다시 보내도 저장·다시 그리기가 일어나지 않게).
      const cur = get().bundle?.cards[id];
      if (!cur) return;
      const same = (Object.keys(patch) as (keyof Card)[]).every((k) => JSON.stringify(patch[k]) === JSON.stringify(cur[k]));
      if (same) return;
      mutate((b) => {
        const c = b.cards[id];
        if (!c) return;
        const textChanged = (patch.body !== undefined && patch.body !== c.body) || (patch.title !== undefined && patch.title !== c.title);
        if (textChanged && (c.body || c.title) && !get().streaming[id]) {
          const last = c.history?.[c.history.length - 1];
          if (!last || Date.now() - Date.parse(last.at) > HISTORY_GAP_MS) {
            c.history = [...(c.history ?? []), { at: now(), title: c.title, body: c.body }].slice(-HISTORY_MAX);
          }
        }
        const { categoryId, ...rest } = patch;
        if (categoryId && categoryId !== c.categoryId) {
          // 카테고리가 바뀌면 그 카테고리의 접두어로 색인을 새로 붙인다.
          // 옛 색인은 별칭으로 남기고, 다른 카드의 [[옛 색인]] 링크도 자동으로 고친다.
          const cat = b.project.categories.find((x) => x.id === categoryId);
          if (cat) {
            c.categoryId = cat.id;
            c.fields = { ...Object.fromEntries(cat.fields.map((f) => [f, ''])), ...c.fields };
            const oldPrefix = c.index.split('-')[0];
            if (oldPrefix !== cat.prefix) reindexCard(b, c, nextIndex(b, cat.prefix));
          }
        }
        Object.assign(c, rest, { updatedAt: now() });
      });
    },
    restoreVersion(id, at) {
      const c = get().bundle?.cards[id];
      const v = c?.history?.find((h) => h.at === at);
      if (!c || !v) return;
      mutate((b) => {
        const cc = b.cards[id];
        cc.history = [...(cc.history ?? []), { at: now(), title: cc.title, body: cc.body }].slice(-HISTORY_MAX);
        cc.title = v.title;
        cc.body = v.body;
        cc.updatedAt = now();
      });
    },
    deleteCard(id) {
      mutate((b) => {
        delete b.cards[id];
        (b.deleted ??= {})[id] = now();
        for (const cv of Object.values(b.canvases)) {
          cv.placements = cv.placements.filter((p) => p.cardId !== id);
          cv.edges = cv.edges.filter((e) => e.source !== id && e.target !== id);
        }
        for (const c of Object.values(b.cards)) if (c.parentId === id) c.parentId = undefined;
      });
      if (get().selectedId === id) set({ selectedId: null, editingId: null });
    },
    removeFromTab(cardId, tabId) {
      mutate((b) => {
        const cv = b.canvases[tabId];
        cv.placements = cv.placements.filter((p) => p.cardId !== cardId);
        // 선은 지우지 않는다: 카드는 그대로 있고 연결(참조)도 유지되며, 다시 캔버스에 놓으면 선이 되살아난다
      });
    },
    placeCard(cardId, tabId, x, y) {
      mutate((b) => {
        const cv = b.canvases[tabId];
        if (!cv.placements.some((p) => p.cardId === cardId)) cv.placements.push({ cardId, x, y });
      });
    },
    duplicateCard(id) {
      const b = get().bundle;
      const tabId = get().activeTabId;
      const src = b?.cards[id];
      if (!b || !src || !tabId) return null;
      const pos = b.canvases[tabId].placements.find((p) => p.cardId === id) ?? { x: 0, y: 0 };
      const { id: _i, index: _x, aliases: _a, history: _h, threadId: _t, parentId: _p, ...rest } = src;
      const newId = get().createCard({
        categoryId: src.categoryId,
        x: pos.x + 40,
        y: pos.y + 40,
        patch: { ...rest, body: `${src.body}\n\n원본: [[${src.index}]]`.trim() },
      });
      get().addEdge(tabId, id, newId, 'link');
      return newId;
    },
    resizeCard: (tabId, cardId, r) =>
      mutate((b) => {
        const p = b.canvases[tabId]?.placements.find((x) => x.cardId === cardId);
        if (!p) return;
        Object.assign(p, { x: r.x, y: r.y, w: Math.round(r.w), h: Math.round(r.h) });
      }),
    moveMany: (tabId, list) =>
      mutate((b) => {
        for (const m of list) {
          const p = b.canvases[tabId]?.placements.find((pp) => pp.cardId === m.id);
          if (p) Object.assign(p, { x: m.x, y: m.y });
        }
      }),

    setEdgeNote: (tabId, id, note) =>
      mutate((b) => {
        const e = b.canvases[tabId]?.edges.find((x) => x.id === id);
        if (e) e.note = note.trim() || undefined;
      }),
    addEdge(tabId, source, target, kind, note) {
      if (source === target) return;
      mutate((b) => {
        const cv = b.canvases[tabId];
        if (cv.edges.some((e) => e.source === source && e.target === target)) return;
        cv.edges.push({ id: uid('e'), source, target, kind, ...(note ? { note } : {}) });
      });
    },
    setEdgeGeometry: (tabId, id, patch) =>
      mutate((b) => {
        const e = b.canvases[tabId]?.edges.find((x) => x.id === id);
        if (!e) return;
        if ('ends' in patch) {
          if (patch.ends && (patch.ends.s || patch.ends.t)) e.ends = patch.ends;
          else delete e.ends;
        }
        if ('bend' in patch) {
          if (patch.bend && (Math.abs(patch.bend.x) > 0.5 || Math.abs(patch.bend.y) > 0.5)) e.bend = patch.bend;
          else delete e.bend;
        }
      }),
    updateEdge: (tabId, id, look) =>
      mutate((b) => {
        const e = b.canvases[tabId]?.edges.find((x) => x.id === id);
        if (!e) return;
        if (look === undefined) delete e.look;
        else e.look = { ...e.look, ...look };
      }),
    removeEdge(tabId, edgeId) {
      mutate((b) => void (b.canvases[tabId].edges = b.canvases[tabId].edges.filter((e) => e.id !== edgeId)));
      if (get().selectedEdgeId === edgeId) set({ selectedEdgeId: null });
    },

    addGroup: (tabId, g) => mutate((b) => void (b.canvases[tabId].groups ??= []).push({ ...g, id: uid('g') })),
    updateGroup: (tabId, id, p) =>
      mutate((b) => {
        const g = b.canvases[tabId].groups?.find((x) => x.id === id);
        if (g) Object.assign(g, p);
      }),
    removeGroup: (tabId, id) =>
      mutate((b) => void (b.canvases[tabId].groups = (b.canvases[tabId].groups ?? []).filter((g) => g.id !== id))),

    addCategory: (c) =>
      mutate((b) => {
        // Claude 답변 카테고리는 항상 맨 뒤
        const at = b.project.categories.findIndex((x) => x.id === AI_CATEGORY_ID);
        b.project.categories.splice(at < 0 ? b.project.categories.length : at, 0, { ...c, id: uid('cat'), builtin: false });
      }),
    updateCategory(id, p) {
      const b = get().bundle;
      const cat = b?.project.categories.find((c) => c.id === id);
      if (!b || !cat) return '카테고리를 찾을 수 없습니다.';
      if (p.prefix !== undefined) {
        p.prefix = p.prefix.toUpperCase();
        if (!/^[A-Z]{1,4}$/.test(p.prefix)) return '접두어: 영문 1~4자';
        if (b.project.categories.some((c) => c.id !== id && c.prefix === p.prefix)) return '이미 사용 중인 접두어';
      }
      mutate((nb) => {
        const c = nb.project.categories.find((x) => x.id === id)!;
        const oldPrefix = c.prefix;
        Object.assign(c, p);
        if (p.prefix && p.prefix !== oldPrefix) {
          // 접두어가 바뀌면 이 카테고리 카드들의 색인을 번호는 그대로 둔 채 바꾼다
          nb.project.counters[p.prefix] = Math.max(nb.project.counters[p.prefix] ?? 0, nb.project.counters[oldPrefix] ?? 0);
          for (const card of Object.values(nb.cards)) {
            if (card.categoryId === id && card.index.startsWith(`${oldPrefix}-`)) {
              reindexCard(nb, card, `${p.prefix}-${card.index.slice(oldPrefix.length + 1)}`);
            }
          }
        }
      });
      return null;
    },
    removeCategory(id) {
      mutate((b) => {
        const cats = b.project.categories;
        if (id === AI_CATEGORY_ID || cats.filter((c) => c.id !== AI_CATEGORY_ID).length <= 1) return;
        const fallback = cats.find((c) => c.id !== id && c.id !== AI_CATEGORY_ID)!;
        for (const card of Object.values(b.cards)) {
          if (card.categoryId === id) {
            card.categoryId = fallback.id;
            reindexCard(b, card, nextIndex(b, fallback.prefix));
          }
        }
        b.project.categories = cats.filter((c) => c.id !== id);
      });
    },
    saveToLibrary(id) {
      const cat = get().bundle?.project.categories.find((c) => c.id === id);
      if (!cat) return;
      const { id: _i, builtin: _b, ...seed } = cat;
      const library = [...get().library.filter((l) => l.prefix !== seed.prefix), seed];
      localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
      set({ library });
      get().showToast(`"${cat.name}" 보관함에 저장됨`);
    },
    removeFromLibrary(prefix) {
      const library = get().library.filter((l) => l.prefix !== prefix);
      localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
      set({ library });
    },

    select: (id) => {
      const s = get();
      const next = { selectedId: id, selectedEdgeId: id ? null : s.selectedEdgeId, editingId: s.editingId === id ? id : null };
      if (next.selectedId === s.selectedId && next.selectedEdgeId === s.selectedEdgeId && next.editingId === s.editingId) return;
      set(next);
    },
    selectEdge: (id) => {
      if (id === get().selectedEdgeId && (!id || get().selectedId === null)) return;
      set({ selectedEdgeId: id, ...(id ? { selectedId: null, multiSelected: [], multiEdges: [] } : {}) });
    },
    setMultiEdges: (ids) => {
      const cur = get().multiEdges;
      if (cur.length === ids.length && cur.every((x, i) => x === ids[i])) return;
      set({ multiEdges: ids });
    },
    setMultiSelected: (ids) => {
      // 같은 목록이면 상태를 바꾸지 않는다(불필요한 다시 그리기·무한 갱신 방지)
      const cur = get().multiSelected;
      if (cur.length === ids.length && cur.every((x, i) => x === ids[i])) return;
      set({ multiSelected: ids });
    },
    setEditing: (id) => set({ editingId: id, ...(id ? { selectedId: id } : {}) }),
    focusCard(id) {
      const b = get().bundle;
      if (!b) return;
      const active = get().activeTabId;
      const onActive = active && b.canvases[active]?.placements.some((p) => p.cardId === id);
      const tab = onActive ? active : b.project.tabs.find((t) => b.canvases[t.id].placements.some((p) => p.cardId === id))?.id;
      set({ selectedId: id, view: 'canvas', ...(tab ? { activeTabId: tab, focus: { cardId: id, nonce: Date.now() } } : {}) });
    },
    setStreaming: (id, on) => set({ streaming: { ...get().streaming, [id]: on } }),
    setError(id, msg) {
      const errors = { ...get().errors };
      if (msg) errors[id] = msg;
      else delete errors[id];
      set({ errors });
    },
  };
});

/** 카드가 놓인 탭들 */
export function tabsOfCard(b: ProjectBundle, cardId: string): Tab[] {
  return b.project.tabs.filter((t) => b.canvases[t.id]?.placements.some((p) => p.cardId === cardId));
}

export function categoryOf(b: ProjectBundle, card: Card): Category {
  return b.project.categories.find((c) => c.id === card.categoryId) ?? b.project.categories[0];
}

/** 복습(플래시카드)은 공부·연구 프로젝트에만 */
export function hasFlashcards(b: ProjectBundle | null): boolean {
  return !!b && (b.project.type === 'study' || b.project.type === 'research');
}
