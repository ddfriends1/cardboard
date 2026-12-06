// 실행 환경(맥 앱 / 웹)에 따라 달라지는 일을 한곳에 모았다.
// 맥 앱: Rust 쪽 명령(src-tauri/src/lib.rs)을 부른다. 웹: 브라우저 기능을 쓴다.

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
const internals = () => (window as unknown as { __TAURI_INTERNALS__?: { invoke: Invoke } }).__TAURI_INTERNALS__;

export const isApp = () => !!internals();

export function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const t = internals();
  if (!t) return Promise.reject(new Error('맥 앱에서만 쓸 수 있는 기능입니다.'));
  return t.invoke<T>(cmd, args);
}

/** 주소를 기본 브라우저로 연다(앱 안에서는 새 창 링크가 열리지 않으므로) */
export function openExternal(url: string) {
  if (isApp()) invoke('open_external', { target: url, reveal: false });
  else window.open(url, '_blank', 'noopener');
}

/** Finder에서 폴더/파일 보여 주기 (맥 앱) */
export function revealInFinder(path: string) {
  return invoke('open_external', { target: path, reveal: true });
}

/** 글 파일 저장: 앱은 저장 창을 띄워 바로 쓰고, 웹은 내려받기 */
export async function saveTextFile(name: string, text: string, type = 'text/plain'): Promise<boolean> {
  if (isApp()) {
    const path = await invoke<string | null>('pick_save_path', { name });
    if (!path) return false;
    await invoke('write_text_file', { path, text });
    return true;
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** 인쇄(PDF로 저장): 앱은 임시 파일을 기본 브라우저로 열어 인쇄 창을 띄운다 */
export async function printHtml(name: string, html: string) {
  const withPrint = html.replace('</body>', '<script>setTimeout(()=>print(),300)</script></body>');
  if (isApp()) {
    const path = await invoke<string>('write_temp_file', { name: `${name}.html`, text: withPrint });
    await invoke('open_external', { target: path, reveal: false });
    return;
  }
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(withPrint);
  w.document.close();
}

/** 앱 안의 링크(target=_blank)를 누르면 기본 브라우저로 열리게 한다 */
export function installLinkHandler() {
  if (!isApp()) return;
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || !/^https?:/.test(a.href)) return;
    e.preventDefault();
    openExternal(a.href);
  });
}
