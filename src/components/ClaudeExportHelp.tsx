// "i" 버튼: Claude 대화를 파일·글로 꺼내는 방법 안내
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';

export default function ClaudeExportHelp({ label = 'Claude 대화 가져오는 법' }: { label?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = 360;
    const up = r.bottom + 420 > window.innerHeight;
    setPos({ left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)), top: up ? r.top - 8 : r.bottom + 8, up });
  }, [open]);
  return (
    <>
      <button ref={btn} type="button" className="help-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Icon name="info" size={14} />
        {label}
      </button>
      {open &&
        pos &&
        createPortal(
          <>
            <div className="menu-scrim fixed" onMouseDown={() => setOpen(false)} />
            <div className="menu help-pop" style={{ position: 'fixed', left: pos.left, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}>
              <h4>대화 하나만 가져오기</h4>
              <ol>
                <li>claude.ai(또는 Claude 앱)에서 해당 대화를 엽니다.</li>
                <li>대화 처음부터 끝까지 끌어서 선택하고 ⌘C로 복사합니다. 답변 하나만이면 답변 아래 복사 아이콘을 눌러도 됩니다.</li>
                <li>
                  여기서 <b>붙여넣기</b>를 고르고 ⌘V로 넣습니다.
                </li>
              </ol>
              <h4>여러 대화를 한꺼번에 가져오기</h4>
              <ol>
                <li>claude.ai → 설정 → 개인정보 보호 → <b>데이터 내보내기</b>를 누릅니다.</li>
                <li>잠시 뒤 메일로 오는 링크에서 zip 파일을 받아 풉니다.</li>
                <li>
                  안의 <code>conversations.json</code>을 <b>파일</b>로 불러오면, 대화 목록에서 정리할 대화를 고를 수 있습니다.
                </li>
              </ol>
              <h4>Claude Code 대화</h4>
              <ol>
                <li>
                  Claude Code에서 <code>/export</code>를 입력하면 대화를 텍스트 파일로 저장하거나 복사할 수 있습니다.
                </li>
                <li>
                  저장한 파일은 <b>파일</b>로, 복사한 내용은 <b>붙여넣기</b>로 넣습니다.
                </li>
              </ol>
              <p className="hint">공유 링크(claude.ai/share/…)는 직접 읽을 수 없습니다.</p>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
