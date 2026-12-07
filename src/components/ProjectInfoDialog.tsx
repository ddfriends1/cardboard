// 프로젝트 정보: 이름 · 설명(로그라인, 연구 질문 등 — Claude에게도 전달)
import { useState } from 'react';
import { useApp } from '../store';
import { PROJECT_TYPES } from '../data/projectTypes';
import Icon from './Icon';

export default function ProjectInfoDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const p = useApp((s) => s.projects.find((x) => x.id === id));
  const open = useApp((s) => (s.bundle?.project.id === id ? s.bundle.project : null));
  const [name, setName] = useState(open?.name ?? p?.name ?? '');
  const [desc, setDesc] = useState(open?.description ?? p?.description ?? '');
  const type = open?.type ?? p?.type;
  const save = async () => {
    await useApp.getState().editProjectInfo(id, { name, description: desc });
    onClose();
  };
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <header className="modal-head">
          <h2>프로젝트 정보</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <label className="field-label">이름</label>
        <input className="big-input" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <label className="field-label">설명</label>
        <textarea className="textarea" rows={4} placeholder="로그라인, 주제, 연구 질문 등 (Claude에게도 전달됩니다)" value={desc} onChange={(e) => setDesc(e.target.value)} />
        {type && <div className="hint">종류: {PROJECT_TYPES[type as keyof typeof PROJECT_TYPES]?.label ?? type}</div>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim()}>
            저장
          </button>
        </div>
      </form>
    </div>
  );
}
