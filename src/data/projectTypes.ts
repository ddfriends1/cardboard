// 프로젝트 종류별 기본 카테고리·탭·Claude 역할.
import type { Category, CategorySeed, ProjectType } from '../types';

type CatSeed = CategorySeed;

const NOTE: CatSeed = { name: '메모', prefix: 'MM', color: '#F6E3A6', icon: '✎', fields: [] };
/** Claude 답변 카드 전용 (모든 프로젝트 공통, 지울 수 없음) */
export const AI_CATEGORY_ID = 'cat_ai';
const AI: CatSeed = { name: 'Claude 답변', prefix: 'AI', color: '#D2E2F5', icon: '✦', fields: [] };

const CHARACTER: CatSeed = { name: '캐릭터', prefix: 'CH', color: '#F5D3CF', icon: '☺', fields: ['이름', '나이', '성별', '직업', '성격', '목표', '결핍', '비밀'] };
const EVENT: CatSeed = { name: '사건', prefix: 'EV', color: '#F3D6BF', icon: '⚡', fields: ['언제', '어디서', '누가', '무엇을', '원인', '결과'] };
const PLOT: CatSeed = { name: '플롯', prefix: 'PL', color: '#DDD7F4', icon: '➰', fields: ['막', '순서', '갈등', '전환점'] };
const PLACE: CatSeed = { name: '장소', prefix: 'LC', color: '#DCEBC9', icon: '⌂', fields: ['이름', '위치', '시대', '분위기', '특징'] };
const CONCEPT: CatSeed = { name: '개념', prefix: 'CO', color: '#CDE8E1', icon: '◆', fields: ['정의', '예시', '관련 개념', '출처'] };

export interface ProjectTypeInfo {
  label: string;
  emoji: string;
  categories: CatSeed[];
  tabs: string[];
  /** Claude에게 주는 역할 설명 */
  role: string;
}

export const PROJECT_TYPES: Record<ProjectType, ProjectTypeInfo> = {
  scenario: {
    label: '시나리오',
    emoji: '🎬',
    categories: [
      NOTE,
      { name: '씬', prefix: 'SC', color: '#EEE6D5', icon: '▣', fields: ['씬 번호', '장소', '낮/밤', '등장인물', '목적', '갈등'] },
      CHARACTER, EVENT, PLOT, PLACE,
      { name: '대사 메모', prefix: 'DL', color: '#EED6EA', icon: '❝', fields: ['화자', '상대', '상황'] },
    ],
    tabs: ['1막', '2막', '3막'],
    role: '영화·드라마 시나리오 작가를 돕는 숙련된 각본 컨설턴트',
  },
  novel: {
    label: '글 (소설)',
    emoji: '📖',
    categories: [
      NOTE,
      { name: '장면', prefix: 'SN', color: '#EEE6D5', icon: '▣', fields: ['시점', '장소', '시간', '등장인물', '목적'] },
      CHARACTER, EVENT, PLOT,
      { name: '세계관', prefix: 'WB', color: '#DCEBC9', icon: '◎', fields: ['분류', '규칙', '역사'] },
    ],
    tabs: ['1장', '2장', '3장'],
    role: '소설가를 돕는 노련한 편집자',
  },
  study: {
    label: '공부',
    emoji: '🎓',
    categories: [
      NOTE, CONCEPT,
      { name: '정의', prefix: 'DF', color: '#D2E2F5', icon: '≡', fields: ['용어', '정의', '출처'] },
      { name: '예제', prefix: 'EX', color: '#E6EFCF', icon: '✓', fields: ['문제', '풀이', '답'] },
      { name: '질문', prefix: 'QS', color: '#F5D3CF', icon: '?', fields: ['답', '난이도'] },
      { name: '요약', prefix: 'SM', color: '#E5E5E1', icon: '∑', fields: ['범위', '핵심'] },
    ],
    tabs: ['1단원', '2단원'],
    role: '학생이 개념을 깊이 이해하도록 돕는 친절한 튜터',
  },
  research: {
    label: '연구',
    emoji: '🔬',
    categories: [
      NOTE,
      { name: '가설', prefix: 'HY', color: '#DDD7F4', icon: 'H', fields: ['근거', '검증 방법', '상태'] },
      { name: '자료', prefix: 'SR', color: '#E5E5E1', icon: '❏', fields: ['저자', '연도', '제목', '출판·게재', 'URL·DOI', '쪽'] },
      CONCEPT,
      { name: '실험', prefix: 'XP', color: '#F3D6BF', icon: '⚗', fields: ['목적', '조건', '방법', '결과', '날짜'] },
      { name: '결론', prefix: 'CN', color: '#DCEBC9', icon: '✔', fields: ['근거', '한계', '후속 과제'] },
    ],
    tabs: ['주제 1', '주제 2'],
    role: '연구자를 돕는 꼼꼼한 연구 조교',
  },
  brainstorm: {
    label: '브레인스토밍',
    emoji: '💡',
    categories: [
      NOTE,
      { name: '아이디어', prefix: 'ID', color: '#F6E3A6', icon: '✦', fields: ['장점', '단점', '다음 단계'] },
      { name: '키워드', prefix: 'KW', color: '#CDE8E1', icon: '#', fields: [] },
      { name: '질문', prefix: 'QS', color: '#F5D3CF', icon: '?', fields: ['답'] },
      { name: '할 일', prefix: 'TD', color: '#D2E2F5', icon: '☐', fields: ['담당', '기한', '상태'] },
      { name: '결정', prefix: 'DC', color: '#DCEBC9', icon: '✔', fields: ['이유', '날짜'] },
    ],
    tabs: ['펼치기', '추리기'],
    role: '아이디어를 넓히고 서로 엮어 주며, 좋은 것을 골라내도록 돕는 브레인스토밍 파트너',
  },
  free: {
    label: '자유 캔버스',
    emoji: '◻',
    categories: [NOTE],
    tabs: ['캔버스'],
    role: '사용자의 생각을 정리하고 넓혀 주는 조수',
  },
};

/** 기본 카테고리의 기본 속성 (접두어 → 속성 목록). 예전에 만든 프로젝트에 빠진 속성을 채울 때 쓴다. */
export const DEFAULT_FIELDS: Record<string, string[]> = Object.fromEntries(
  Object.values(PROJECT_TYPES).flatMap((p) => p.categories.map((c) => [c.prefix, c.fields] as const)),
);

export function seedCategories(type: ProjectType): Category[] {
  const cats = PROJECT_TYPES[type].categories.map((c, i) => ({ ...c, id: `cat_${c.prefix.toLowerCase()}_${i}`, builtin: true }));
  cats.push({ ...AI, id: AI_CATEGORY_ID, builtin: true });
  return cats;
}
