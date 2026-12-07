// 앱 전용 선 아이콘 (16px 격자, 1.5px 선). 이모지 대신 쓴다.
const P: Record<string, string> = {
  cursor: 'M4 2.5l8.5 5-3.8.9-1.9 3.6z',
  hand: 'M5.5 8V3.8a1 1 0 012 0V7.5m0-.5V2.8a1 1 0 012 0V7m0-.3V3.8a1 1 0 012 0v5.4c0 2.6-1.8 4.3-4.2 4.3-1.6 0-2.6-.7-3.5-1.9L3 8.9a1 1 0 011.6-1.2l.9 1',
  plus: 'M8 3v10M3 8h10',
  frame: 'M2.5 4.5h11v8h-11z M2.5 2.5v2M13.5 2.5v2',
  search: 'M7 12A5 5 0 107 2a5 5 0 000 10zM10.6 10.6L14 14',
  settings: 'M8 10a2 2 0 100-4 2 2 0 000 4z M13 8.7V7.3l-1.6-.4-.4-1 .9-1.4-1-1-1.4.9-1-.4L8.7 2.4H7.3l-.4 1.6-1 .4-1.4-.9-1 1 .9 1.4-.4 1-1.6.4v1.4l1.6.4.4 1-.9 1.4 1 1 1.4-.9 1 .4.4 1.6h1.4l.4-1.6 1-.4 1.4.9 1-1-.9-1.4.4-1z',
  sidebar: 'M2.5 3.5h11v9h-11z M6 3.5v9',
  chevronDown: 'M4 6l4 4 4-4',
  chevronRight: 'M6 4l4 4-4 4',
  x: 'M4 4l8 8M12 4l-8 8',
  trash: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5',
  copy: 'M5.5 5.5h7v7h-7z M3.5 10.5v-7h7',
  sparkle: 'M8 2l1.3 3.7L13 7l-3.7 1.3L8 12l-1.3-3.7L3 7l3.7-1.3z',
  send: 'M2.5 8l11-5-4 11-2-4.5z',
  reply: 'M6 4L2.5 7.5 6 11 M2.5 7.5H10a3.5 3.5 0 013.5 3.5v1',
  history: 'M2.5 8a5.5 5.5 0 101.6-3.9M2.5 2.5v2.6h2.6 M8 5v3l2 1.5',
  link: 'M6.8 9.2a2.5 2.5 0 003.5 0l2-2a2.5 2.5 0 00-3.5-3.5l-.6.6 M9.2 6.8a2.5 2.5 0 00-3.5 0l-2 2a2.5 2.5 0 003.5 3.5l.6-.6',
  upload: 'M8 10.5V2.5M5 5.5l3-3 3 3 M2.5 10v3.5h11V10',
  download: 'M8 2.5v8M5 7.5l3 3 3-3 M2.5 10v3.5h11V10',
  doc: 'M4 2.5h5.5L12 5v8.5H4z M9.5 2.5V5H12',
  palette: 'M8 2.5a5.5 5.5 0 000 11c.8 0 1.2-.6 1-1.3-.3-.9.3-1.7 1.2-1.7H12a1.5 1.5 0 001.5-1.5A5.5 5.5 0 008 2.5z M5 7.5h.01M7 5h.01M10 5.5h.01',
  tag: 'M2.5 2.5h5l6 6-5 5-6-6z M5.5 5.5h.01',
  more: 'M4 8h.01M8 8h.01M12 8h.01',
  check: 'M3.5 8.5l3 3 6-7',
  edit: 'M10.5 3l2.5 2.5L6 12.5H3.5V10z',
  layers: 'M8 2.5l5.5 3L8 8.5l-5.5-3z M2.5 8.5L8 11.5l5.5-3 M2.5 11L8 14l5.5-3',
  pin: 'M8 9.5V14 M5 2.5h6l-1 3.5 2 2.5H4l2-2.5z',
  undo: 'M5.5 4L2.5 7l3 3 M2.5 7h7a4 4 0 010 8H7',
  redo: 'M10.5 4l3 3-3 3 M13.5 7h-7a4 4 0 000 8H9',
  bulb: 'M6 11.5h4 M6.5 13.5h3 M8 2.5a4 4 0 00-2.4 7.2c.5.4.9 1 .9 1.8h3c0-.8.4-1.4.9-1.8A4 4 0 008 2.5z',
  blank: 'M3 3h10v10H3z',
  info: 'M8 14A6 6 0 108 2a6 6 0 000 12z M8 7.2v3.6 M8 5.2h.01',
  home: 'M2.5 7.5L8 3l5.5 4.5 M4 6.5v7h8v-7 M6.8 13.5v-3.5h2.4v3.5',
  clapper: 'M2.5 6.5h11v7h-11z M2.5 6.5l1.5-3.5 9.5 0 0 3.5 M6 3l-1.5 3.5 M9.5 3L8 6.5',
  book: 'M8 4.5c-1.5-1-3.5-1.3-5.5-1v9c2-.3 4 0 5.5 1 1.5-1 3.5-1.3 5.5-1v-9c-2-.3-4 0-5.5 1z M8 4.5v9',
  cap: 'M8 3L1.5 6 8 9l6.5-3z M4 7.3v3.4c1.2 1 2.5 1.5 4 1.5s2.8-.5 4-1.5V7.3 M14.5 6v4',
  flask: 'M6.5 2.5h3 M7 2.5v4L3.5 12.5a1 1 0 00.9 1.5h7.2a1 1 0 00.9-1.5L9 6.5v-4 M5 10h6',
};

export type IconName = keyof typeof P;

export default function Icon({ name, size = 16, className }: { name: keyof typeof P | string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={P[name] ?? ''} />
    </svg>
  );
}
