// 자료 불러오기: PDF·Word·한글·텍스트·유튜브·웹 글·Claude 대화 → Claude가 카드로 정리 → 골라서 캔버스에 추가
import { useEffect, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useApp } from '../store';
import { textColorFor } from '../lib/color';
import { ACCEPT, fileToSource, linkToSource } from '../import/sources';
import { organize, placeOrganized, type Mode, type Organized, type Source } from '../import/organize';
import type { ClaudeConversation } from '../import/extract';
import { isApp } from '../platform';
import Icon from './Icon';
import Select from './Select';
import ClaudeExportHelp from './ClaudeExportHelp';

type Tab = 'file' | 'link' | 'paste';

/** 불러오기 창을 열 때 미리 채워 둘 값 (auto = 열자마자 바로 정리 시작) */
export interface ImportInit {
  file?: File;
  url?: string;
  text?: string;
  textName?: string;
  auto?: boolean;
}

/** 어디서든 불러오기 창 열기(파일을 끌어다 놓았으면 그 파일과 함께) */
export function openImport(init?: File | ImportInit) {
  const detail: ImportInit = init instanceof File ? { file: init } : (init ?? {});
  window.dispatchEvent(new CustomEvent('cardboard:import', { detail }));
}

const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: 'auto', label: '카드로 나누기', hint: '분량에 맞게' },
  { value: 'few', label: '핵심만', hint: '3~6장' },
  { value: 'summary', label: '요약 한 장', hint: '자료 카드만' },
];

export default function ImportDialog({ init = {}, onClose }: { init?: ImportInit; onClose: () => void }) {
  const bundle = useApp((s) => s.bundle)!;
  const { screenToFlowPosition } = useReactFlow();
  const [tab, setTab] = useState<Tab>(init.url ? 'link' : init.text ? 'paste' : 'file');
  const [mode, setMode] = useState<Mode>('auto');
  const [extra, setExtra] = useState('');
  const [url, setUrl] = useState(init.url ?? '');
  const [paste, setPaste] = useState(init.text ?? '');
  const [pasteName, setPasteName] = useState(init.textName ?? '');
  const [file, setFile] = useState<File | null>(init.file ?? null);
  const [convs, setConvs] = useState<ClaudeConversation[] | null>(null);
  const [convPick, setConvPick] = useState<string | null>(null);
  const [convQ, setConvQ] = useState('');
  const [phase, setPhase] = useState<'input' | 'reading' | 'thinking' | 'review'>('input');
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Organized | null>(null);
  const [src, setSrc] = useState<{ name: string; url?: string; note?: string }>({ name: '' });
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Claude 대화 내보내기 파일이면 대화 목록부터 보여 준다
  useEffect(() => {
    setConvs(null);
    setConvPick(null);
    if (!file || !file.name.toLowerCase().endsWith('.json')) return;
    fileToSource(file)
      .then((r) => 'conversations' in r && setConvs(r.conversations))
      .catch(() => {});
  }, [file]);

  const ready =
    (tab === 'file' && !!file && (!convs || !!convPick)) || (tab === 'link' && /^https?:\/\/\S+/.test(url.trim())) || (tab === 'paste' && paste.trim().length > 20);

  const run = async () => {
    setErr(null);
    try {
      setPhase('reading');
      let source: Source;
      if (tab === 'file') {
        if (convs) {
          const c = convs.find((x) => x.id === convPick)!;
          source = { kind: 'text', name: `Claude 대화: ${c.name}`, text: c.text };
        } else {
          const r = await fileToSource(file!);
          if (!('source' in r)) throw new Error('대화를 하나 고르세요');
          source = r.source;
        }
      } else if (tab === 'link') source = await linkToSource(url);
      else source = { kind: 'text', name: pasteName.trim() || '붙여넣은 글', text: paste };
      setSrc({ name: source.name, url: 'url' in source ? source.url : undefined, note: 'note' in source ? source.note : undefined });
      setPhase('thinking');
      const r = await organize(source, mode, extra);
      setResult(r);
      setPhase('review');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPhase('input');
    }
  };

  // 새 프로젝트를 자료로 시작한 경우: 창이 열리자마자 정리 시작
  const autoRan = useRef(false);
  useEffect(() => {
    if (!init.auto || autoRan.current) return;
    if (init.file?.name.toLowerCase().endsWith('.json')) return; // 대화 목록에서 먼저 고르기
    autoRan.current = true;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const add = () => {
    if (!result) return;
    const r = document.querySelector('.canvas')?.getBoundingClientRect();
    const center = r ? screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 };
    placeOrganized(result, src.name, src.url, center);
    onClose();
  };

  const catOf = (prefix: string) => bundle.project.categories.find((c) => c.prefix === prefix) ?? bundle.project.categories[0];
  const picked = result?.cards.filter((c) => c.pick).length ?? 0;
  const busy = phase === 'reading' || phase === 'thinking';

  return (
    <div className="modal-bg" onMouseDown={busy ? undefined : onClose}>
      <div className="modal wide import" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && !busy && onClose()}>
        <header className="modal-head">
          <h2>자료 불러오기</h2>
          <button className="icon-btn" onClick={onClose} disabled={busy}>
            <Icon name="x" />
          </button>
        </header>

        {phase === 'review' && result ? (
          <>
            <div className="import-summary">
              <b>{result.title || src.name}</b>
              {result.summary && <p>{result.summary}</p>}
            </div>
            {src.note && <div className="hint import-note">{src.note}</div>}
            {result.cards.length > 0 && (
              <>
                <div className="row between">
                  <span className="field-label">카드 {result.cards.length}장 · 추가할 것만 고르세요</span>
                  <button className="text-btn" onClick={() => setResult({ ...result, cards: result.cards.map((c) => ({ ...c, pick: picked !== result.cards.length })) })}>
                    {picked === result.cards.length ? '모두 해제' : '모두 선택'}
                  </button>
                </div>
                <div className="import-cards">
                  {result.cards.map((c, i) => {
                    const cat = catOf(c.prefix);
                    return (
                      <label key={i} className={`import-card ${c.pick ? 'on' : ''}`} style={{ background: cat.color, color: textColorFor(cat.color) }}>
                        <input
                          type="checkbox"
                          checked={c.pick}
                          onChange={(e) => setResult({ ...result, cards: result.cards.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)) })}
                        />
                        <span className="import-card-cat">{cat.name}</span>
                        <b>{c.title}</b>
                        <span className="import-card-body">{c.body}</span>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
            <div className="row end">
              <button className="btn ghost" onClick={() => setPhase('input')}>
                다시 정리
              </button>
              <button className="btn primary" onClick={add}>
                {result.cards.length ? `${picked}장 추가` : '자료 카드 추가'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="seg full">
              {(
                [
                  ['file', '파일'],
                  ['link', '링크'],
                  ['paste', '붙여넣기'],
                ] as const
              ).map(([id, label]) => (
                <button key={id} className={tab === id ? 'on' : ''} disabled={busy} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>

            <div className="row end help-row">
              <ClaudeExportHelp />
            </div>
            {tab === 'file' && (
              <>
                <div
                  className={`drop-zone ${over ? 'over' : ''} ${file ? 'has' : ''}`}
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
                  <Icon name="upload" size={20} />
                  {file ? <b>{file.name}</b> : <b>파일을 끌어다 놓거나 눌러서 고르기</b>}
                  <span>PDF · Word(.docx) · 한글(.hwp, .hwpx) · 텍스트 · Claude 대화 내보내기(.json)</span>
                  <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={(e) => e.target.files?.[0] && setFile(e.target.files[0])} />
                </div>
                {convs && (
                  <div className="conv-list">
                    <input placeholder={`대화 ${convs.length}개 중 찾기`} value={convQ} onChange={(e) => setConvQ(e.target.value)} />
                    <div className="conv-items">
                      {convs
                        .filter((c) => !convQ || c.name.toLowerCase().includes(convQ.toLowerCase()))
                        .slice(0, 200)
                        .map((c) => (
                          <button key={c.id} className={`conv-item ${convPick === c.id ? 'on' : ''}`} onClick={() => setConvPick(c.id)}>
                            <span>{c.name}</span>
                            <span className="hint">메시지 {c.messages}개</span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === 'link' && (
              <>
                <input className="big-input" autoFocus placeholder="https://… (유튜브 영상, 웹 글)" value={url} onChange={(e) => setUrl(e.target.value)} />
                <div className="hint">
                  {isApp() ? '유튜브는 자막을 가져올 수 있으면 자막까지, 아니면 제목·설명을 정리합니다.' : '웹에서는 Claude가 링크를 직접 읽습니다.'} 영상 내용을 확실히 정리하려면 유튜브의 ‘스크립트 표시’에서 자막을 복사해 붙여넣기에 넣으세요.
                </div>
              </>
            )}

            {tab === 'paste' && (
              <>
                <input placeholder="제목 (선택)" value={pasteName} onChange={(e) => setPasteName(e.target.value)} />
                <textarea className="textarea import-paste" placeholder="Claude 대화, 메모, 기사 등을 붙여 넣으세요" value={paste} onChange={(e) => setPaste(e.target.value)} />
              </>
            )}

            <div className="set-row">
              <label>정리 방식</label>
              <div className="set-control">
                <Select value={mode} onChange={setMode} options={MODES} />
              </div>
            </div>
            <div className="set-row">
              <label>추가 요청</label>
              <div className="set-control">
                <input placeholder="예: 등장인물 위주로, 3장까지만" value={extra} onChange={(e) => setExtra(e.target.value)} />
              </div>
            </div>

            {err && <div className="error-text">{err}</div>}
            <div className="row end">
              {busy && (
                <span className="import-status">
                  <i className="spinner" />
                  {phase === 'reading' ? '자료 읽는 중…' : 'Claude가 정리하는 중…'}
                </span>
              )}
              <button className="btn primary" disabled={!ready || busy} onClick={run}>
                정리하기
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
