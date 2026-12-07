// 자료 불러오기 창 열기. (화면 부품 파일과 분리해 둔다: 섞여 있으면 개발 중 자동 새로 그리기가 어긋나 앱이 깨질 수 있다)

/** 불러오기 창을 열 때 미리 채워 둘 값 (auto = 열자마자 바로 정리 시작) */
export interface ImportInit {
  file?: File;
  url?: string;
  text?: string;
  textName?: string;
  auto?: boolean;
}

const EVENT = 'cardboard:import';

/** 어디서든 불러오기 창 열기(파일을 끌어다 놓았으면 그 파일과 함께) */
export function openImport(init?: File | ImportInit) {
  const detail: ImportInit = init instanceof File ? { file: init } : (init ?? {});
  window.dispatchEvent(new CustomEvent(EVENT, { detail }));
}

/** 창을 여는 신호 받기. 파일이 아닌 값이 파일 자리에 들어오면 버린다 */
export function onOpenImport(fn: (init: ImportInit) => void): () => void {
  const on = (e: Event) => {
    const d = ((e as CustomEvent<ImportInit>).detail ?? {}) as ImportInit;
    fn({ ...d, file: d.file instanceof File ? d.file : undefined });
  };
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
}
