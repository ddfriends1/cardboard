// 카테고리 관리: 만들기 · 고치기(이름, 접두어, 색, 속성) · 지우기 · 이 기기의 보관함에 저장해 다른 프로젝트에서 다시 쓰기
import { useState } from 'react';
import { useApp } from '../store';
import { AI_CATEGORY_ID } from '../data/projectTypes';
import { PASTELS } from '../lib/color';
import type { Category, CategorySeed } from '../types';
import Icon from './Icon';
import { askConfirm } from './Dialogs';

const EMPTY: CategorySeed = { name: '', prefix: '', color: PASTELS[5], icon: '', fields: [] };

function CategoryForm({ initial, onSave, onCancel, submitLabel }: { initial: CategorySeed; onSave: (c: CategorySeed) => string | null; onCancel: () => void; submitLabel: string }) {
  const [c, setC] = useState(initial);
  const [fields, setFields] = useState(initial.fields.join(', '));
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="cat-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!c.name.trim()) return setErr('이름을 정해 주세요.');
        const r = onSave({ ...c, name: c.name.trim(), prefix: c.prefix.toUpperCase(), fields: fields.split(',').map((f) => f.trim()).filter(Boolean) });
        setErr(r);
      }}
    >
      <div className="cat-form-row">
        <input autoFocus placeholder="이름 (예: 소품)" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
        <input className="mono prefix-input" placeholder="접두어" maxLength={4} value={c.prefix} onChange={(e) => setC({ ...c, prefix: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} />
      </div>
      <input placeholder="속성 (쉼표로 구분, 예: 주인, 용도)" value={fields} onChange={(e) => setFields(e.target.value)} />
      <div className="palette">
        {PASTELS.map((p) => (
          <button type="button" key={p} className={`swatch ${p === c.color ? 'on' : ''}`} style={{ background: p }} onClick={() => setC({ ...c, color: p })} />
        ))}
        <label className="swatch custom" title="직접 고르기">
          <input type="color" value={c.color} onChange={(e) => setC({ ...c, color: e.target.value })} />
        </label>
      </div>
      {err && <div className="error-text">{err}</div>}
      <div className="row end">
        <button type="button" className="btn ghost" onClick={onCancel}>
          취소
        </button>
        <button type="submit" className="btn primary">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

export default function CategoryDialog({ onClose }: { onClose: () => void }) {
  const bundle = useApp((s) => s.bundle)!;
  const library = useApp((s) => s.library);
  const app = useApp.getState();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const cats = bundle.project.categories;
  const userCats = cats.filter((c) => c.id !== AI_CATEGORY_ID);
  const countOf = (id: string) => Object.values(bundle.cards).filter((c) => c.categoryId === id).length;
  const prefixTaken = (p: string, except?: string) => cats.some((c) => c.prefix === p && c.id !== except);

  const validateNew = (c: CategorySeed) => {
    if (!/^[A-Z]{1,4}$/.test(c.prefix)) return '접두어는 영문 1~4자로 정해 주세요.';
    if (prefixTaken(c.prefix)) return '이미 쓰는 접두어입니다.';
    return null;
  };

  const Row = ({ cat }: { cat: Category }) => {
    const inLib = library.some((l) => l.prefix === cat.prefix);
    if (editing === cat.id)
      return (
        <CategoryForm
          initial={cat}
          submitLabel="저장"
          onCancel={() => setEditing(null)}
          onSave={(c) => {
            const r = app.updateCategory(cat.id, c);
            if (!r) setEditing(null);
            return r;
          }}
        />
      );
    return (
      <div className="cat-row">
        <span className="swatch-md" style={{ background: cat.color }} />
        <span className="cat-name">{cat.name}</span>
        <span className="mono muted">{cat.prefix}</span>
        <span className="muted small">{countOf(cat.id)}장</span>
        <span className="grow" />
        {cat.id !== AI_CATEGORY_ID && (
          <>
            <button className="icon-btn ghost" title={inLib ? '보관함에 이미 있음 (다시 저장하면 덮어씀)' : '이 기기의 보관함에 저장'} onClick={() => app.saveToLibrary(cat.id)}>
              <Icon name={inLib ? 'check' : 'download'} size={14} />
            </button>
            <button className="icon-btn ghost" title="고치기" onClick={() => setEditing(cat.id)}>
              <Icon name="edit" size={14} />
            </button>
            <button
              className="icon-btn ghost"
              title="지우기"
              disabled={userCats.length <= 1}
              onClick={async () => {
                const n = countOf(cat.id);
                const fallback = userCats.find((c) => c.id !== cat.id)!;
                const ok = await askConfirm(`"${cat.name}" 카테고리를 지울까요?`, {
                  message: n ? `이 카테고리의 카드 ${n}장은 "${fallback.name}"(으)로 옮겨지고 색인이 새로 붙습니다.` : undefined,
                  okLabel: '삭제',
                  danger: true,
                });
                if (ok) app.removeCategory(cat.id);
              }}
            >
              <Icon name="trash" size={14} />
            </button>
          </>
        )}
      </div>
    );
  };

  const available = library.filter((l) => !prefixTaken(l.prefix));

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal wide" onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>카테고리</h2>
          <button className="icon-btn" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <p className="hint">카드의 색인은 카테고리 접두어로 붙습니다 (예: 소품 PR → PR-001). 접두어를 바꾸면 카드 색인과 링크가 모두 함께 바뀝니다.</p>

        <div className="cat-list">
          {cats.map((c) => (
            <Row key={c.id} cat={c} />
          ))}
        </div>
        {editing === 'new' ? (
          <CategoryForm
            initial={EMPTY}
            submitLabel="만들기"
            onCancel={() => setEditing(null)}
            onSave={(c) => {
              const r = validateNew(c);
              if (r) return r;
              app.addCategory(c);
              setEditing(null);
              return null;
            }}
          />
        ) : (
          <button className="btn ghost left" onClick={() => setEditing('new')}>
            <Icon name="plus" size={14} /> 새 카테고리
          </button>
        )}

        <h3 className="modal-sub">이 기기의 보관함</h3>
        <p className="hint">보관함에 저장한 카테고리는 다른 프로젝트에서도 바로 꺼내 쓸 수 있고, 새 프로젝트를 만들 때 함께 넣을 수 있습니다.</p>
        {library.length === 0 && <div className="empty-note">아직 비어 있어요. 위 목록에서 ↓ 버튼으로 저장하세요.</div>}
        <div className="cat-list">
          {library.map((l) => {
            const used = prefixTaken(l.prefix);
            return (
              <div className="cat-row" key={l.prefix}>
                <span className="swatch-md" style={{ background: l.color }} />
                <span className="cat-name">{l.name}</span>
                <span className="mono muted">{l.prefix}</span>
                {l.fields.length > 0 && <span className="muted small">{l.fields.join(', ')}</span>}
                <span className="grow" />
                <button className="btn ghost small" disabled={used} onClick={() => app.addCategory(l)} title={used ? '이 프로젝트에 같은 접두어가 있음' : ''}>
                  {used ? '추가됨' : '이 프로젝트에 추가'}
                </button>
                <button className="icon-btn ghost" title="보관함에서 지우기" onClick={() => app.removeFromLibrary(l.prefix)}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
            );
          })}
        </div>
        {available.length > 1 && (
          <button className="btn ghost left" onClick={() => available.forEach((l) => app.addCategory(l))}>
            보관함 카테고리 모두 추가
          </button>
        )}
      </div>
    </div>
  );
}
