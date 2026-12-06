// 화면 일부에서 오류가 나도 흰 화면으로 끝나지 않게: 무슨 오류인지 보여 주고 다시 시도할 수 있게 한다.
import { Component, type ReactNode } from 'react';

export default class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error('[Cardboard] 화면 오류', error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <h2>{this.props.label ?? '화면'}을(를) 그리다 문제가 생겼어요</h2>
        <p>작업한 내용은 저장되어 있습니다. 다시 시도해도 같은 문제가 나면 아래 오류 내용을 알려 주세요.</p>
        <pre>{this.state.error.message}</pre>
        <div className="row">
          <button className="btn primary" onClick={() => this.setState({ error: null })}>다시 시도</button>
          <button className="btn ghost" onClick={() => location.reload()}>새로고침</button>
        </div>
      </div>
    );
  }
}
