// 앱 전체에서 쓰는 고르기 상자. 브라우저 기본 <select>는 운영체제마다 모양이 제각각이라 직접 만든다.
// 목록은 화면 맨 위층(portal)에 띄워서 패널·대화상자 안에서도 잘리지 않는다. 키보드(↑↓·Enter·Esc)로도 고를 수 있다.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';

export interface Option<T extends string> {
  value: T;
  label: ReactNode;
  /** 목록에서 앞에 붙는 색 점 */
  color?: string;
  hint?: ReactNode;
}

interface Props<T extends string> {
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  /** bare = 테두리 없는 글자형(머리말 등), field = 입력칸 모양 */
  variant?: 'bare' | 'field';
  title?: string;
  className?: string;
  placeholder?: ReactNode;
  align?: 'left' | 'right';
}

export default function Select<T extends string>({ value, options, onChange, variant = 'field', title, className = '', placeholder, align = 'left' }: Props<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value);

  const place = () => {
    const r = btn.current!.getBoundingClientRect();
    const h = Math.min(320, options.length * 34 + 12);
    const up = r.bottom + h + 8 > window.innerHeight && r.top > h + 8;
    setPos({ left: align === 'right' ? r.right : r.left, top: up ? r.top - 6 : r.bottom + 6, width: r.width, up });
  };

  useLayoutEffect(() => {
    if (!open) return;
    place();
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (list.current?.contains(e.target as globalThis.Node) || btn.current?.contains(e.target as globalThis.Node)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => !list.current?.contains(e.target as globalThis.Node) && setOpen(false);
    window.addEventListener('mousedown', close, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', () => setOpen(false), { once: true });
    return () => {
      window.removeEventListener('mousedown', close, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const pick = (v: T) => {
    setOpen(false);
    if (v !== value) onChange(v);
    btn.current?.focus();
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`select select-${variant} ${open ? 'open' : ''} ${className}`}
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            setOpen(true);
            return;
          }
          if (!open) return;
          if (e.key === 'ArrowDown') setActive((a) => Math.min(options.length - 1, a + 1));
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
          else if (e.key === 'Enter' || e.key === ' ') options[active] && pick(options[active].value);
          else if (e.key === 'Escape') setOpen(false);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {current?.color && <span className="select-dot" style={{ background: current.color }} />}
        <span className="select-label">{current ? current.label : <span className="select-ph">{placeholder}</span>}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={list}
            className="select-list"
            role="listbox"
            style={{
              left: align === 'right' ? undefined : pos.left,
              right: align === 'right' ? window.innerWidth - pos.left : undefined,
              top: pos.up ? undefined : pos.top,
              bottom: pos.up ? window.innerHeight - pos.top : undefined,
              minWidth: Math.max(pos.width, 180),
            }}
          >
            {options.map((o, i) => (
              <button
                key={o.value}
                type="button"
                data-i={i}
                role="option"
                aria-selected={o.value === value}
                className={`select-item ${i === active ? 'active' : ''} ${o.value === value ? 'on' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o.value)}
              >
                {o.color && <span className="select-dot" style={{ background: o.color }} />}
                <span className="select-item-label">
                  {o.label}
                  {o.hint && <span className="select-hint">{o.hint}</span>}
                </span>
                {o.value === value && <Icon name="check" size={13} />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
