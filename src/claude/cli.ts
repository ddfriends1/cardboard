// 구독 방식(맥 앱의 claude 명령) 호출은 모두 여기로: 설정에서 고른 모델을 함께 넘긴다.
import { isApp, invoke } from '../platform';
import { useApp } from '../store';

export function runClaudeCli(system: string, prompt: string, file?: string): Promise<string> {
  if (!isApp()) return Promise.reject(new Error('Claude 구독은 맥 앱 전용입니다. 설정에서 API 키를 사용하세요.'));
  const model = useApp.getState().settings.cliModel || null;
  return (file ? invoke<string>('claude_cli_file', { system, prompt, file, model }) : invoke<string>('claude_cli', { system, prompt, model })).catch((e) => {
    // 앱(Rust)에서 온 오류는 글자 그대로이므로 Error로 바꿔 화면에 보이게 한다
    throw e instanceof Error ? e : new Error(String(e));
  });
}
