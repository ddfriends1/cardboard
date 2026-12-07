// 새 프로젝트: 이름 + 종류. 종류에 맞는 카테고리·탭이 미리 만들어지고, 보관함 카테고리도 골라 넣을 수 있다.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { PROJECT_TYPES } from '../data/projectTypes';
import type { ProjectType } from '../types';
import Icon from './Icon';
import { TYPE_ICON } from './typeIcons';
import { openImport } from '../import/openImport';
import ClaudeExportHelp from './ClaudeExportHelp';
import { ACCEPT } from '../import/sources';

export default function NewProjectDialog({ onClose, initialType = 'scenario' }: { onClose: () => void; initialType?: ProjectType }) {
  const createProject = useApp((s) => s.createProject);
  const library = useApp((s) => s.library);
  const [name, setName] = useState('');
  const [type, setType] = useState<ProjectType>(initialType);
  const [picked, setPicked] = useState<string[]>([]);
  const [src, setSrc] = useState<'none' | 'file' | 'link' | 'paste'>('none');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const srcBox = useRef<HTMLDivElement>(null);
  // 자료 종류를 고르면 그 입력칸이 보이게 스크롤
  useEffect(() => {
    if (src !== 'none') setTimeout(() => srcBox.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 0);
  }, [src]);
  const info = PROJECT_TYPES[type];
  const hasSource = (src === 'file' && !!file) || (src === 'link' && /^https?:\/\/\S+/.test(url.trim())) || (src === 'paste' && text.trim().length > 20);
  // 자료가 있으면 이름을 비워도 된다: 파일 이름·링크 주소로 정한다
  const fallbackName = src === 'file' && file ? file.name.replace(/\.[^.]+$/, '') : src === 'link' && url ? url.replace(/^https?:\/\/(www\.)?/, '').split(/[/?#]/)[0] : '';
  const finalName = name.trim() || (hasSource ? fallbackName || '새 프로젝트' : '');
  const create = async () => {
    if (!finalName) return;
    await createProject(finalName, type, library.filter((l) => picked.includes(l.prefix)));
    onClose();
    if (hasSource) {
      // 프로젝트가 열린 뒤 자료 불러오기 창을 띄우고 바로 정리 시작
      setTimeout(() => {
        if (src === 'file') openImport({ file: file!, auto: true });
        else if (src === 'link') openImport({ url: url.trim(), auto: true });
        else openImport({ text, auto: true });
      }, 50);
    }
  };
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>새 프로젝트</h2>
          <button className="icon-btn" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <input className="big-input" autoFocus placeholder={hasSource && fallbackName ? `프로젝트 이름 (비우면 "${fallbackName}")` : '프로젝트 이름'} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && create()} />
        <div className="choice-grid four">
          {(Object.keys(PROJECT_TYPES) as ProjectType[]).map((t) => (
            <button key={t} className={`choice type-choice ${t === type ? 'on' : ''}`} onClick={() => setType(t)}>
              <Icon name={TYPE_ICON[t]} size={17} />
              <b>{PROJECT_TYPES[t].label}</b>
            </button>
          ))}
        </div>
        <dl className="summary">
          <dt>카테고리</dt>
          <dd>{info.categories.map((c) => c.name).join(' · ')}</dd>
          <dt>탭</dt>
          <dd>{info.tabs.join(' · ')}</dd>
        </dl>
        <div className="row between">
          <div className="label">자료로 시작 (선택)</div>
          <ClaudeExportHelp />
        </div>
        <div className="seg full">
          {(
            [
              ['none', '없음'],
              ['file', '파일'],
              ['link', '링크'],
              ['paste', '붙여넣기'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={src === id ? 'on' : ''} onClick={() => setSrc(id)}>
              {label}
            </button>
          ))}
        </div>
        {src === 'file' && (
          <div
            className={`drop-zone compact ${over ? 'over' : ''} ${file ? 'has' : ''}`}
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              const f = e.dataTransfer.files[0];
              if (f) setFile(f);
            }}
          >
            <Icon name="upload" size={16} />
            <b>{file ? file.name : '파일을 끌어다 놓거나 눌러서 고르기'}</b>
            <span>PDF · Word · 한글 · 텍스트 · Claude 대화 내보내기</span>
            <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={(e) => e.target.files?.[0] && setFile(e.target.files[0])} />
          </div>
        )}
        {src === 'link' && <input placeholder="https://… (유튜브 영상, 웹 글)" value={url} onChange={(e) => setUrl(e.target.value)} />}
        {src === 'paste' && <textarea className="textarea" rows={4} placeholder="Claude 대화, 메모, 기사 등" value={text} onChange={(e) => setText(e.target.value)} />}
        <div ref={srcBox} />
        {src !== 'none' && <div className="hint">만들면 Claude가 자료를 이 프로젝트의 카드로 정리하고, 고른 카드를 첫 탭에 놓습니다.</div>}
        {library.length > 0 && (
          <>
            <div className="label">보관함에서 함께 넣기</div>
            <div className="chips">
              {library.map((l) => (
                <button
                  key={l.prefix}
                  className={`chip ${picked.includes(l.prefix) ? 'on' : ''}`}
                  onClick={() => setPicked((p) => (p.includes(l.prefix) ? p.filter((x) => x !== l.prefix) : [...p, l.prefix]))}
                >
                  <span className="swatch-sm" style={{ background: l.color }} />
                  {l.name}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="row end">
          <button className="btn ghost" onClick={onClose}>
            취소
          </button>
          <button className="btn primary" disabled={!finalName || (src !== 'none' && !hasSource)} onClick={create}>
            {hasSource ? '만들고 자료 정리' : '만들기'}
          </button>
        </div>
      </div>
    </div>
  );
}
