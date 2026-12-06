// 앱 안의 확인/입력 창. 브라우저 기본 confirm()·prompt()는 맥 앱(WebKit 창)에서 뜨지 않아
// 삭제 같은 기능이 "아무 반응 없음"이 되므로, 모든 확인·입력을 이 창으로 처리한다.
import { useEffect, useRef, useState } from 'react';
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

const useDialogs = create<{ req: Req | null }>(() => ({ req: null }));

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

export function DialogHost() {
  const req = useDialogs((s) => s.req);
  const [text, setText] = useState('');
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (req) {
      setText(req.value ?? '');
      if (req.kind === 'confirm') setTimeout(() => okRef.current?.focus(), 0);
    }
  }, [req]);
  if (!req) return null;
  const close = (v: unknown) => {
    useDialogs.setState({ req: null });
    req.resolve(v);
  };
  const cancel = () => close(req.kind === 'confirm' ? false : null);
  const ok = () => close(req.kind === 'confirm' ? true : text);
  return (
    <div className="modal-bg" onMouseDown={cancel}>
      <form
        className="modal small"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && cancel()}
        onSubmit={(e) => {
          e.preventDefault();
          ok();
        }}
      >
        <h2 className="dialog-title">{req.title}</h2>
        {req.message && <p className="dialog-msg">{req.message}</p>}
        {req.kind === 'prompt' && <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} />}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={cancel}>
            취소
          </button>
          <button ref={okRef} type="submit" className={`btn ${req.danger ? 'danger-fill' : 'primary'}`}>
            {req.okLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
