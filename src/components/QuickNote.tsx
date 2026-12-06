// 빠른 메모: ⌘/Ctrl + Shift + M 으로 어디서든 바로 카드 추가 (맥 앱에서는 전역 단축키로 확장 예정)
import { useEffect, useState } from 'react';
import { useApp } from '../store';


export default function QuickNote() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const bundle = useApp((s) => s.bundle)!;
  const [cat, setCat] = useState(bundle.project.categories[0].id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!open) return null;
  const save = () => {
    const s = useApp.getState();
    const tab = s.activeTabId!;
    const n = s.bundle!.canvases[tab].placements.length;
    const [first, ...rest] = text.trim().split('\n');
    const id = s.createCard({ categoryId: cat, x: -400, y: n * 30, patch: { title: first.slice(0, 60), body: rest.join('\n').trim() } });
    s.showToast('빠른 메모를 카드로 추가했습니다.');
    s.focusCard(id);
    setText('');
    setOpen(false);
  };
  return (
    <div className="modal-bg" onClick={() => setOpen(false)}>
      <div className="modal quick" onClick={(e) => e.stopPropagation()}>
        <h2>빠른 메모</h2>
        <textarea
          className="textarea"
          autoFocus
          placeholder="첫 줄은 제목이 됩니다. ⌘/Ctrl+Enter로 저장"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim()) save();
          }}
        />
        <div className="row">
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            {bundle.project.categories.filter((c) => c.prefix !== 'AI').map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button className="btn primary" disabled={!text.trim()} onClick={save}>
            저장
          </button>
        </div>
      </div>
    </div>
  );
}
