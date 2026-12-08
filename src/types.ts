// 앱 전체에서 쓰는 데이터 모양. 저장 파일(.md / .json) 구조와 1:1로 맞춘다.

export type ProjectType = 'scenario' | 'novel' | 'study' | 'research' | 'brainstorm' | 'free';

export interface Category {
  id: string;
  name: string;
  /** 색인 접두어 (예: CH → CH-012) */
  prefix: string;
  /** 기본 카드 색 (파스텔) */
  color: string;
  icon: string;
  /** 이 카테고리 카드가 기본으로 갖는 입력 칸 이름들 */
  fields: string[];
  builtin: boolean;
}

export interface Tab {
  id: string;
  name: string;
  /** 이 탭(막·챕터 등)에 대한 설명 */
  description?: string;
}

export interface Project {
  id: string;
  name: string;
  type: ProjectType;
  /** 프로젝트 설명(로그라인·연구 질문 등) */
  description?: string;
  categories: Category[];
  tabs: Tab[];
  /** 접두어별 마지막 색인 번호 */
  counters: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export type Author = 'user' | 'claude';

export interface CardSuggestion {
  prefix: string;
  title: string;
  note: string;
}

export interface Shortcut {
  kind: 'url' | 'file';
  target: string;
}

export interface Card {
  id: string;
  /** 사람이 읽는 고유 색인 (예: CH-012). 한 번 붙으면 바뀌지 않는다. */
  index: string;
  aliases: string[];
  title: string;
  categoryId: string;
  /** 지정하지 않으면 카테고리 색을 쓴다 */
  color?: string;
  /** 본문 (마크다운) */
  body: string;
  fields: Record<string, string>;
  author: Author;
  /** 사용자가 이 카드를 Claude에게 보내기로 선택했는가 */
  sendToClaude: boolean;
  /** 대화 묶음 id — 같은 대화 줄기의 카드들이 공유 */
  threadId?: string;
  /** 대화에서 바로 앞 카드 */
  parentId?: string;
  /** Claude 답변의 원문 전체 (요약 카드 안에 접어서 보관) */
  fullAnswer?: string;
  suggestions?: CardSuggestion[];
  /** 연구용: 출처 / 링크 */
  source?: string;
  /** 바로가기 카드: 누르면 열리는 링크나 이 맥의 파일·폴더 */
  shortcut?: Shortcut;
  /** 플래시카드 복습 상태 (라이트너 상자 방식) */
  review?: { box: number; due: string };
  /** 이전 내용 기록 (버전 기록) */
  history?: { at: string; title: string; body: string }[];
  createdAt: string;
  updatedAt: string;
}

/** 한 탭 위에 카드가 놓인 위치. 카드 원본은 하나, 배치는 탭마다 따로. */
export interface Placement {
  cardId: string;
  x: number;
  y: number;
  /** 사용자가 조절한 너비(없으면 기본 너비) */
  w?: number;
  /** 사용자가 조절한 최소 높이(내용이 더 많으면 알아서 늘어남) */
  h?: number;
}

export type EdgeKind = 'conversation' | 'link';

/** 선 모양: auto = 테마 기본 */
export type EdgePath = 'auto' | 'curve' | 'straight' | 'step';
export type EdgeEnd = 'none' | 'arrow' | 'open' | 'dot' | 'bar';
export type EdgeDash = 'solid' | 'dashed' | 'dotted';

export interface EdgeLook {
  path: EdgePath;
  width: number;
  start: EdgeEnd;
  end: EdgeEnd;
  dash: EdgeDash;
  /** 비우면 테마 색 */
  color?: string;
}

export interface Edge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  /** 두 카드가 어떤 관계인지(선을 고르면 오른쪽 패널에 보임) */
  note?: string;
  /** 이 선만의 모양. 없으면 설정의 기본 모양 */
  look?: Partial<EdgeLook>;
  /** 사용자가 끌어 옮긴 선 끝 위치(카드의 변 + 비율). 없으면 자동(가장 가까운 점) */
  ends?: { s?: EdgeEndPos; t?: EdgeEndPos };
  /** 사용자가 끌어 옮긴 선 가운데(기본 위치에서 얼마나 옮겼는지). 없으면 자동 */
  bend?: { x: number; y: number };
}

export interface EdgeEndPos {
  side: 'top' | 'right' | 'bottom' | 'left';
  t: number;
}

/** 캔버스 위 카드들을 묶는 큰 상자 (예: 2막) */
export interface Group {
  id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

export interface CanvasData {
  placements: Placement[];
  edges: Edge[];
  groups?: Group[];
}

/** 프로젝트 하나를 통째로 담는 묶음 (저장 단위) */
export interface ProjectBundle {
  project: Project;
  cards: Record<string, Card>;
  canvases: Record<string, CanvasData>;
  /** 지운 카드 id → 지운 시각. 다른 기기와 합칠 때 지운 카드가 되살아나지 않게 한다 */
  deleted?: Record<string, string>;
}

export type ClaudeMode = 'api' | 'cli';

export interface Settings {
  mode: ClaudeMode;
  apiKey: string;
  model: string;
  effort: 'low' | 'medium' | 'high';
  themeId: string;
  /** 앱 전체(화면·카드)에 쓰는 글꼴 하나 */
  fontFamily: string;
  fontSize: number;
  edgeDefaults: Record<EdgeKind, EdgeLook>;
  /** Claude에게 보낼 때: linked = 연결된 카드만 자세히(절약), full = 탭 전체 */
  contextScope: 'linked' | 'full';
  /** 구독 방식 모델. 비우면 Claude Code 설정을 따름 */
  cliModel: string;
  /** 맥 앱: 프로젝트 폴더를 두는 곳(비우면 ~/Documents/Cardboard) */
  dataDir?: string;
}

/** 시스템(이 기기)에 저장해 두고 여러 프로젝트에서 다시 쓰는 카테고리 */
export type CategorySeed = Omit<Category, 'id' | 'builtin'>;
