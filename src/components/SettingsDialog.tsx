// 설정: Claude 연결, 글꼴(앱 전체 하나로 통일), 테마
import { useState } from 'react';
import { useApp, SYSTEM_FONT } from '../store';
import { THEMES } from '../data/themes';
import ThemeBackground from './ThemeBackground';
import Icon from './Icon';
import { StorageSettings, SyncSettingsSection } from './SyncSettings';
import { isApp } from '../platform';

const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 — 기본' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 — 빠르고 저렴' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 — 가장 빠르고 저렴' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2 — 가장 강력, 비쌈' },
];

const FONT_PRESETS = [
  { label: '시스템 기본 (애플 SD 산돌고딕 Neo)', value: SYSTEM_FONT },
  { label: 'Pretendard', value: '"Pretendard", ' + SYSTEM_FONT },
  { label: '나눔고딕', value: '"NanumGothic", "Nanum Gothic", ' + SYSTEM_FONT },
  { label: 'Noto Sans KR', value: '"Noto Sans KR", ' + SYSTEM_FONT },
  { label: '명조 (애플명조)', value: '"AppleMyungjo", "Nanum Myeongjo", "Noto Serif KR", serif' },
];

type LocalFont = { family: string };
declare global {
  interface Window {
    queryLocalFonts?: () => Promise<LocalFont[]>;
  }
}

export default function SettingsDialog({ onClose }: { onClose: () => void }) {
  const settings = useApp((s) => s.settings);
  const set = useApp((s) => s.setSettings);
  const [families, setFamilies] = useState<string[] | null>(null);
  const [fontErr, setFontErr] = useState<string | null>(null);
  const currentFamily = settings.fontFamily.split(',')[0].replace(/"/g, '').trim();

  const loadFonts = async () => {
    try {
      const list = await window.queryLocalFonts!();
      setFamilies([...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b, 'ko')));
    } catch {
      setFontErr('글꼴 목록을 읽을 권한이 없습니다. 아래 칸에 글꼴 이름을 직접 써도 됩니다.');
    }
  };

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal wide" onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>설정</h2>
          <button className="icon-btn" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>

        <h3 className="modal-sub">Claude</h3>
        <div className="choice-grid">
          <button className={`choice ${settings.mode === 'api' ? 'on' : ''}`} onClick={() => set({ mode: 'api' })}>
            <b>API 키</b>
            <span>맥·아이패드·아이폰 모두. 쓴 만큼 요금.</span>
          </button>
          <button className={`choice ${settings.mode === 'cli' ? 'on' : ''}`} disabled={!isApp()} onClick={() => set({ mode: 'cli' })}>
            <b>Claude 구독</b>
            <span>{isApp() ? '이 맥에 설치된 Claude Code로 답합니다. 추가 요금 없음.' : '맥 앱에서만 쓸 수 있어요.'}</span>
          </button>
        </div>
        {settings.mode === 'api' && (
          <div className="form-grid">
            <label>API 키</label>
            <input type="password" placeholder="sk-ant-…" value={settings.apiKey} onChange={(e) => set({ apiKey: e.target.value })} />
            <span />
            <span className="hint">console.anthropic.com → API Keys에서 발급. 이 기기에만 저장되고 프로젝트 파일에는 들어가지 않습니다.</span>
            <label>모델</label>
            <select value={settings.model} onChange={(e) => set({ model: e.target.value })}>
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <label>답변 깊이</label>
            <div className="seg full">
              {(['low', 'medium', 'high'] as const).map((e) => (
                <button key={e} className={settings.effort === e ? 'on' : ''} onClick={() => set({ effort: e })}>
                  {{ low: '가볍게', medium: '보통', high: '깊게' }[e]}
                </button>
              ))}
            </div>
          </div>
        )}

        <h3 className="modal-sub">저장 위치</h3>
        <StorageSettings />

        <h3 className="modal-sub">기기 간 동기화 (Google 드라이브)</h3>
        <SyncSettingsSection />

        <h3 className="modal-sub">글꼴</h3>
        <div className="form-grid">
          <label>글꼴</label>
          <select
            value={FONT_PRESETS.find((f) => f.value === settings.fontFamily)?.value ?? '__custom'}
            onChange={(e) => e.target.value !== '__custom' && set({ fontFamily: e.target.value })}
          >
            {FONT_PRESETS.map((f) => (
              <option key={f.label} value={f.value}>
                {f.label}
              </option>
            ))}
            <option value="__custom">{FONT_PRESETS.some((f) => f.value === settings.fontFamily) ? '직접 고르기…' : `직접: ${currentFamily}`}</option>
          </select>
          <label>설치된 글꼴</label>
          <div className="row">
            {families ? (
              <select value={families.includes(currentFamily) ? currentFamily : ''} onChange={(e) => set({ fontFamily: `"${e.target.value}", ${SYSTEM_FONT}` })}>
                <option value="">이 컴퓨터의 글꼴 {families.length}개</option>
                {families.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            ) : (
              <input
                placeholder="글꼴 이름 직접 쓰기 (예: Spoqa Han Sans Neo)"
                onKeyDown={(e) => {
                  const v = (e.target as HTMLInputElement).value.trim();
                  if (e.key === 'Enter' && v) set({ fontFamily: `"${v}", ${SYSTEM_FONT}` });
                }}
              />
            )}
            {!families && typeof window.queryLocalFonts === 'function' && (
              <button className="btn ghost" onClick={loadFonts}>
                목록 불러오기
              </button>
            )}
          </div>
          {fontErr && (
            <>
              <span />
              <span className="error-text">{fontErr}</span>
            </>
          )}
          <label>글자 크기</label>
          <div className="row">
            <input type="range" min={12} max={18} step={1} value={settings.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} />
            <span className="mono">{settings.fontSize}px</span>
          </div>
          <span />
          <div className="font-preview">가나다라 ABC 123 — 그녀는 문을 열고 들어섰다.</div>
        </div>

        <h3 className="modal-sub">테마</h3>
        <div className="theme-grid">
          {THEMES.map((t) => (
            <button key={t.id} className={`theme-card ${t.id === settings.themeId ? 'on' : ''}`} onClick={() => set({ themeId: t.id })}>
              <span className="theme-thumb lg">
                      <ThemeBackground theme={t} zoom={0.7} className="thumb-bg" />
                <i style={{ background: '#F6E3A6' }} />
                <i style={{ background: '#D2E2F5' }} />
              </span>
              <span>{t.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
