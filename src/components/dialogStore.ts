// 확인/입력 창 요청 보관소와 여는 함수. 화면 부품(Dialogs.tsx)과 분리해 둔다.
import { create } from 'zustand';

interface Req {
  kind: 'confirm' | 'prompt';
  title: string;
  message?: string;
  okLabel: string;
  danger?: boolean;
  value?: string;
  resolve: (v: unknown) => void;
}

export const useDialogs = create<{ req: Req | null }>(() => ({ req: null }));

/** 확인 창. 확인을 누르면 true */
export function askConfirm(title: string, opts: { message?: string; okLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) =>
    useDialogs.setState({ req: { kind: 'confirm', title, message: opts.message, okLabel: opts.okLabel ?? '확인', danger: opts.danger, resolve: resolve as (v: unknown) => void } }),
  );
}

/** 글자 입력 창. 취소하면 null */
export function askText(title: string, value = '', okLabel = '확인'): Promise<string | null> {
  return new Promise((resolve) => useDialogs.setState({ req: { kind: 'prompt', title, value, okLabel, resolve: resolve as (v: unknown) => void } }));
}
