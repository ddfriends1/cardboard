// 새 프로젝트: 이름 + 종류. 종류에 맞는 카테고리·탭이 미리 만들어지고, 보관함 카테고리도 골라 넣을 수 있다.
import { useState } from 'react';
import { useApp } from '../store';
import { PROJECT_TYPES } from '../data/projectTypes';
import type { ProjectType } from '../types';
import Icon from './Icon';

export default function NewProjectDialog({ onClose, initialType = 'scenario' }: { onClose: () => void; initialType?: ProjectType }) {
  const createProject = useApp((s) => s.createProject);
  const library = useApp((s) => s.library);
  const [name, setName] = useState('');
  const [type, setType] = useState<ProjectType>(initialType);
  const [picked, setPicked] = useState<string[]>([]);
  const info = PROJECT_TYPES[type];
  const create = async () => {
    if (!name.trim()) return;
    await createProject(name.trim(), type, library.filter((l) => picked.includes(l.prefix)));
    onClose();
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
        <input className="big-input" autoFocus placeholder="프로젝트 이름" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
        <div className="choice-grid four">
          {(Object.keys(PROJECT_TYPES) as ProjectType[]).map((t) => (
            <button key={t} className={`choice type-choice ${t === type ? 'on' : ''}`} onClick={() => setType(t)}>
              <Icon name={({ scenario: 'clapper', novel: 'book', study: 'cap', research: 'flask' } as const)[t]} size={17} />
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
          <button className="btn primary" disabled={!name.trim()} onClick={create}>
            만들기
          </button>
        </div>
      </div>
    </div>
  );
}
