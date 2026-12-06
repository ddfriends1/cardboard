import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import './styles.css';
import App from './components/App';
import ErrorBoundary from './components/ErrorBoundary';
import { installLinkHandler } from './platform';

// 맥 앱(Tauri) 안에서 열렸는지 표시: 창 왼쪽 위 신호등 버튼 자리를 비워 두는 데 쓴다.
if ('__TAURI_INTERNALS__' in window) document.documentElement.dataset.shell = 'mac-app';
installLinkHandler();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary label="앱">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// 개발 중 자동 점검용: 브라우저 콘솔/테스트 도구에서 앱 상태에 접근할 수 있게 한다(배포판에는 들어가지 않음).
if (import.meta.env.DEV) import('./store').then((m) => ((window as unknown as { __store: unknown }).__store = m.useApp));

// 웹(배포판)에서만: 오프라인에서도 열리도록 서비스 워커 등록. 맥 앱·개발 중에는 쓰지 않는다.
if (import.meta.env.PROD && !('__TAURI_INTERNALS__' in window) && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
