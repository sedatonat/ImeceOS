'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import { DEFAULT_PALETTE, DIM_PALETTE } from '@/lib/palettes';
import { tx } from '@/lib/tx';

type Mode = 'light' | 'dim' | 'dark';
const MODES: Mode[] = ['light', 'dim', 'dark'];
const PALETTE: Record<Mode, string> = { light: `${DEFAULT_PALETTE}Light`, dim: DIM_PALETTE, dark: DEFAULT_PALETTE };
const HOVER_MS = 2000;

/** Dimmed mode: the sun halfway below the horizon. */
const HalfSun = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 17h18M7 21h10M7.5 17a4.5 4.5 0 0 1 9 0M12 6v3M4.5 9.5l2 2M19.5 9.5l-2 2" />
  </svg>
);
const icon = (m: Mode, size: number): ReactNode => (m === 'light' ? <Sun size={size} aria-hidden="true" /> : m === 'dim' ? <HalfSun size={size} /> : <Moon size={size} aria-hidden="true" />);

/** Click: light → dimmed → dark. Right click, or resting on it for two seconds: all three side by side. */
export default function ThemeButton() {
  const [mode, setMode] = useState<Mode>('light');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const names: Record<Mode, string> = { light: tx('Light'), dim: tx('Dimmed'), dark: tx('Dark') };

  const wait = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };
  const choose = (m: Mode) => {
    document.documentElement.setAttribute('data-palette', PALETTE[m]);
    document.cookie = `pal=${PALETTE[m]}; path=/; max-age=31536000; samesite=lax`;
    setMode(m);
  };

  useEffect(() => {
    const p = document.documentElement.getAttribute('data-palette') ?? '';
    setMode(p === DIM_PALETTE ? 'dim' : p.endsWith('Light') ? 'light' : 'dark');
    return () => clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (box.current?.contains(document.activeElement)) button.current?.focus();
      setOpen(false);
    };
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div ref={box} className="relative"
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { clearTimeout(timer.current); if (!open) wait(() => setOpen(true), HOVER_MS); } }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') wait(() => setOpen(false), 350); }}
      onContextMenu={(e) => { e.preventDefault(); clearTimeout(timer.current); setOpen(true); }}>
      <button ref={button} type="button" onClick={() => { clearTimeout(timer.current); choose(MODES[(MODES.indexOf(mode) + 1) % 3]); }}
        aria-label={`${tx('Theme')}: ${names[mode]}`} aria-expanded={open}
        className="relief-sm grid h-9 w-9 place-items-center rounded-lg !no-underline text-gold hover:bg-surface">{icon(mode, 15)}</button>
      {open && (
        <div className="absolute bottom-full left-1/2 z-50 -translate-x-1/2 pb-2">
          <div role="group" aria-label={tx('Theme')} className="theme-track">
            <span aria-hidden="true" className="theme-knob" style={{ transform: `translateX(${MODES.indexOf(mode) * 100}%)` }} />
            {MODES.map((m) => (
              <button key={m} type="button" aria-label={names[m]} title={names[m]} aria-pressed={m === mode} onClick={() => choose(m)}>{icon(m, 19)}</button>))}
          </div>
        </div>)}
    </div>
  );
}
