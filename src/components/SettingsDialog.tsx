// 설정: 왼쪽 탭(모양 · Claude · 계정 · 저장) + 오른쪽 내용
import { useState } from 'react';
import { useApp, SYSTEM_FONT } from '../store';
import { THEMES } from '../data/themes';
import ThemeBackground from './ThemeBackground';
import Icon, { type IconName } from './Icon';
import Select from './Select';
import AccountButton from './Account';
import { StorageSettings } from './SyncSettings';
import { useSync } from '../sync/sync';
import { isApp } from '../platform';

const MODELS = [
  { value: 'claude-opus-5-5', label: 'Claude Opus 5.5', hint: '기본 · 균형' },
  { value: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', hint: '빠르고 저렴' },
  { value: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', hint: '가장 빠르고 저렴' },
  { value: 'claude-fable-5-2', label: 'Claude Fable 5.2', hint: '가장 강력 · 비쌈' },
];

const CLI_MODELS = [
  { value: '', label: 'Claude Code 설정 따르기', hint: '터미널에서 쓰는 모델' },
  { value: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', hint: '가장 빠르고 가벼움' },
  { value: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', hint: '균형' },
  { value: 'claude-opus-5-5', label: 'Claude Opus 5.5', hint: '정교함' },
  { value: 'claude-fable-5-2', label: 'Claude Fable 5.2', hint: '가장 강력' },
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

type Tab = 'look' | 'claude' | 'account' | 'storage';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'look', label: '모양', icon: 'palette' },
  { id: 'claude', label: 'Claude', icon: 'sparkle' },
  { id: 'account', label: '계정·동기화', icon: 'link' },
  { id: 'storage', label: '저장', icon: 'layers' },
];

export default function SettingsDialog({ onClose, initialTab = 'look' }: { onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal settings" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <nav className="settings-nav">
          <h2>설정</h2>
          {TABS.map((t) => (
            <button key={t.id} className={`settings-tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
              <Icon name={t.icon} size={15} />
              {t.label}
            </button>
          ))}
        </nav>
        <section className="settings-body">
          <header className="settings-head">
            <h3>{TABS.find((t) => t.id === tab)!.label}</h3>
            <button className="icon-btn" onClick={onClose} title="닫기 (Esc)">
              <Icon name="x" />
            </button>
          </header>
          <div className="settings-scroll">
            {tab === 'look' && <LookTab />}
            {tab === 'claude' && <ClaudeTab />}
            {tab === 'account' && <AccountTab />}
            {tab === 'storage' && <StorageSettings />}
          </div>
        </section>
      </div>
    </div>
  );
}

function Row({ label, children, hint }: { label: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="set-row">
      <label>{label}</label>
      <div className="set-control">
        {children}
        {hint && <div className="hint">{hint}</div>}
      </div>
    </div>
  );
}

function LookTab() {
  const settings = useApp((s) => s.settings);
  const set = useApp((s) => s.setSettings);
  const [families, setFamilies] = useState<string[] | null>(null);
  const [fontErr, setFontErr] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const currentFamily = settings.fontFamily.split(',')[0].replace(/"/g, '').trim();
  const presetValue = FONT_PRESETS.find((f) => f.value === settings.fontFamily)?.value ?? '__custom';

  return (
    <>
      <div className="set-group">
        <div className="set-group-title">테마</div>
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

      <div className="set-group">
        <div className="set-group-title">글꼴</div>
        <Row label="글꼴">
          <Select
            value={presetValue}
            onChange={(v) => v !== '__custom' && set({ fontFamily: v })}
            options={[
              ...FONT_PRESETS.map((f) => ({ value: f.value, label: f.label })),
              ...(presetValue === '__custom' ? [{ value: '__custom', label: `직접: ${currentFamily}` }] : []),
            ]}
          />
        </Row>
        <Row label="다른 글꼴" hint={fontErr}>
          {families ? (
            <Select
              value={families.includes(currentFamily) ? currentFamily : ''}
              placeholder={`이 컴퓨터의 글꼴 ${families.length}개`}
              onChange={(v) => set({ fontFamily: `"${v}", ${SYSTEM_FONT}` })}
              options={families.map((f) => ({ value: f, label: <span style={{ fontFamily: `"${f}"` }}>{f}</span> }))}
            />
          ) : (
            <div className="row">
              <input
                placeholder="글꼴 이름 (예: Spoqa Han Sans Neo)"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && custom.trim() && set({ fontFamily: `"${custom.trim()}", ${SYSTEM_FONT}` })}
              />
              <button className="btn" disabled={!custom.trim()} onClick={() => set({ fontFamily: `"${custom.trim()}", ${SYSTEM_FONT}` })}>
                적용
              </button>
              {typeof window.queryLocalFonts === 'function' && (
                <button
                  className="btn ghost"
                  onClick={async () => {
                    try {
                      const list = await window.queryLocalFonts!();
                      setFamilies([...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b, 'ko')));
                    } catch {
                      setFontErr('글꼴 목록 권한 없음 — 이름을 직접 입력하세요');
                    }
                  }}
                >
                  목록에서 고르기
                </button>
              )}
            </div>
          )}
        </Row>
        <Row label="글자 크기">
          <div className="row">
            <input type="range" min={12} max={18} step={1} value={settings.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} />
            <span className="mono">{settings.fontSize}px</span>
          </div>
        </Row>
        <div className="font-preview">가나다라 ABC 123 — 그녀는 문을 열고 들어섰다.</div>
      </div>
    </>
  );
}

function ClaudeTab() {
  const settings = useApp((s) => s.settings);
  const set = useApp((s) => s.setSettings);
  return (
    <>
      <div className="set-group">
        <div className="set-group-title">연결 방식</div>
        <div className="choice-grid">
          <button className={`choice ${settings.mode === 'api' ? 'on' : ''}`} onClick={() => set({ mode: 'api' })}>
            <b>API 키</b>
            <span>모든 기기 · 사용량만큼 요금</span>
          </button>
          <button className={`choice ${settings.mode === 'cli' ? 'on' : ''}`} disabled={!isApp()} onClick={() => set({ mode: 'cli' })}>
            <b>Claude 구독</b>
            <span>{isApp() ? '설치된 Claude Code 사용 · 추가 요금 없음' : '맥 앱 전용'}</span>
          </button>
        </div>
      </div>
      <div className="set-group">
        <Row
          label="보낼 범위"
          hint={
            settings.contextScope === 'full'
              ? '탭의 모든 카드 내용을 보냅니다. 카드가 많으면 토큰이 몇 배로 듭니다.'
              : '보내는 카드와 연결된 카드는 내용까지, 같은 탭의 나머지는 제목만 보냅니다.'
          }
        >
          <div className="seg full">
            <button className={settings.contextScope === 'linked' ? 'on' : ''} onClick={() => set({ contextScope: 'linked' })}>
              연결된 카드만 (절약)
            </button>
            <button className={settings.contextScope === 'full' ? 'on' : ''} onClick={() => set({ contextScope: 'full' })}>
              탭 전체
            </button>
          </div>
        </Row>
        {settings.mode === 'cli' && (
          <Row label="모델" hint="구독 사용량에서 차감됩니다. 큰 모델일수록 빨리 줄어듭니다.">
            <Select value={settings.cliModel} onChange={(v) => set({ cliModel: v })} options={CLI_MODELS} />
          </Row>
        )}
      </div>
      {settings.mode === 'api' && (
        <div className="set-group">
          <Row label="API 키" hint="console.anthropic.com에서 발급 · 이 기기에만 저장">
            <input type="password" placeholder="sk-ant-…" value={settings.apiKey} onChange={(e) => set({ apiKey: e.target.value.trim() })} />
          </Row>
          <Row label="모델">
            <Select value={settings.model} onChange={(v) => set({ model: v })} options={MODELS} />
          </Row>
          <Row label="답변 깊이">
            <div className="seg full">
              {(['low', 'medium', 'high'] as const).map((e) => (
                <button key={e} className={settings.effort === e ? 'on' : ''} onClick={() => set({ effort: e })}>
                  {{ low: '가볍게', medium: '보통', high: '깊게' }[e]}
                </button>
              ))}
            </div>
          </Row>
        </div>
      )}
    </>
  );
}

function AccountTab() {
  const { email } = useSync();
  return (
    <div className="set-group">
      {email ? (
        <>
          <p className="set-lead">같은 계정으로 로그인한 모든 기기에서 자동으로 동기화됩니다.</p>
          <AccountButton />
        </>
      ) : (
        <>
          <p className="set-lead">로그인하면 모든 기기에서 같은 프로젝트를 씁니다.</p>
          <AccountButton />
        </>
      )}
      <p className="hint">내 계정만 접근할 수 있습니다. 로그아웃해도 이 기기의 데이터는 유지됩니다.</p>
    </div>
  );
}
