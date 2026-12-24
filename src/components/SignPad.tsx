'use client';
import { useRef, useState, type PointerEvent } from 'react';
import { Eraser } from 'lucide-react';
import { tx } from '@/lib/tx';

/** A box to sign in with a finger, a pen or the mouse. The strokes are kept as one line drawing, 320 by 120. */
export default function SignPad({ name = 'signature', value = '', onChange }: { name?: string; value?: string; onChange?: (path: string) => void }) {
  const [path, setPath] = useState(value), box = useRef<SVGSVGElement>(null), last = useRef<[number, number] | null>(null), line = useRef(value);
  const at = (e: PointerEvent): [number, number] => { const r = box.current!.getBoundingClientRect(), c = (v: number, m: number) => Math.round(Math.max(0, Math.min(m, v)) * 10) / 10; return [c(((e.clientX - r.left) / r.width) * 320, 320), c(((e.clientY - r.top) / r.height) * 120, 120)]; };
  const down = (e: PointerEvent<SVGSVGElement>) => { e.preventDefault(); box.current!.setPointerCapture(e.pointerId); last.current = at(e); line.current += `M${last.current[0]} ${last.current[1]}`; };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (!last.current) return;
    const [x, y] = at(e);
    if (Math.hypot(x - last.current[0], y - last.current[1]) < 1.2 || line.current.length > 38000) return;
    last.current = [x, y]; line.current += `L${x} ${y}`; setPath(line.current);
  };
  const up = () => { if (!last.current) return; last.current = null; setPath(line.current); onChange?.(line.current); };
  const clear = () => { line.current = ''; setPath(''); onChange?.(''); };
  return (
    <div className="relative w-full max-w-[460px]">
      <svg ref={box} viewBox="0 0 320 120" role="img" aria-label={tx('Sign here')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="block w-full cursor-crosshair rounded-lg border border-border bg-canvas" style={{ touchAction: 'none', aspectRatio: '320 / 120' }}>
        <line x1="16" x2="304" y1="96" y2="96" className="stroke-border" strokeWidth="1" strokeDasharray="4 4" />
        <path d={path || 'M0 0'} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {path ? <button type="button" onClick={clear} className="btn-ghost absolute end-2 top-2 inline-flex items-center gap-1.5"><Eraser size={14} aria-hidden />{tx('Clear')}</button> : <span className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-[13px] text-muted">{tx('Sign here')}</span>}
      <input type="hidden" name={name} value={path} />
    </div>
  );
}
