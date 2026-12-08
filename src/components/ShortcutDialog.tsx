// 바로가기 만들기: 링크 주소, 또는 (맥 앱) 파일·폴더 고르기
import { useState } from 'react';
import { isApp, invoke } from '../platform';
import { createShortcutCard, toUrl } from '../lib/shortcut';
import type { Shortcut } from '../types';
import Icon from './Icon';

export default function ShortcutDialog({ at, onClose }: { at: { x: number; y: number }; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const valid = toUrl(url);
  const make = (s: Shortcut) => {
    createShortcutCard(s, at.x, at.y, title);
    onClose();
  };
  const pick = async (cmd: 'pick_file' | 'pick_folder') => {
    const p = await invoke<string | null>(cmd, { prompt: cmd === 'pick_file' ? '바로가기를 만들 파일' : '바로가기를 만들 폴더' });
    if (p) make({ kind: 'file', target: p });
  };
  return (
    <div className="modal-bg" onMouseDown={onClose} onDoubleClick={(e) => e.stopPropagation()}>
      <form
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) make({ kind: 'url', target: valid });
        }}
      >
        <header className="modal-head">
          <h2>바로가기 추가</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <input autoFocus placeholder="링크 주소 (https://…)" value={url} onChange={(e) => setUrl(e.target.value)} />
        <input placeholder="이름 (선택)" value={title} onChange={(e) => setTitle(e.target.value)} />
        {isApp() ? (
          <div className="row">
            <button type="button" className="btn" onClick={() => pick('pick_file')}>
              <Icon name="doc" size={14} /> 파일 고르기
            </button>
            <button type="button" className="btn" onClick={() => pick('pick_folder')}>
              <Icon name="layers" size={14} /> 폴더 고르기
            </button>
          </div>
        ) : (
          <div className="hint">파일·폴더 바로가기는 맥 앱에서 만들 수 있습니다.</div>
        )}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn primary" disabled={!valid}>
            링크 추가
          </button>
        </div>
      </form>
    </div>
  );
}
