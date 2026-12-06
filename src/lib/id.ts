// 겹치지 않는 내부 id (파일 이름·참조용). 사람이 보는 색인은 store의 nextIndex가 만든다.
export function uid(prefix: string): string {
  const rand = crypto.getRandomValues(new Uint32Array(2));
  return `${prefix}_${Date.now().toString(36)}${rand[0].toString(36)}${rand[1].toString(36).slice(0, 4)}`;
}

export function now(): string {
  return new Date().toISOString();
}
