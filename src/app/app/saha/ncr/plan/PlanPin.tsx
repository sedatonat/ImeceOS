'use client';
import { useState } from 'react';

type Pin = { x: number; y: number; label: string; sev?: string };

/** Akış 2 · Kat planında pin: plana dokun → nokta (0–1 oransal) kaydedilir; revizyon değişse de yer korunur. */
export default function PlanPin({ src, pins, init, action, hidden, submitLabel, skipHref }: {
  src: string; pins: Pin[]; init?: { x: number; y: number } | null;
  action: (f: FormData) => void; hidden: Record<string, string>; submitLabel: string; skipHref?: string;
}) {
  const [p, setP] = useState<{ x: number; y: number } | null>(init ?? null);
  const pick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setP({ x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) });
  };
  const dot = (s?: string) => (s === 'critical' ? 'bg-danger' : s === 'major' ? 'bg-warn' : 'bg-accent');
  return (
    <form action={action} className="space-y-3">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input type="hidden" name="pin_x" value={p?.x ?? ''} /><input type="hidden" name="pin_y" value={p?.y ?? ''} />
      <div className="relative overflow-hidden rounded-xl border border-border bg-white">
        <button type="button" onClick={pick} aria-label="Planda nokta seç" className="block w-full cursor-crosshair">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="Kat planı" className="block w-full select-none" draggable={false} />
        </button>
        {pins.map((x, i) => (
          <span key={i} title={x.label} style={{ left: `${x.x * 100}%`, top: `${x.y * 100}%` }} className={`pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-full rounded-full rounded-es-none border-2 border-white ${dot(x.sev)}`} />
        ))}
        {p && <span style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-full rounded-es-none border-[3px] border-white bg-gold px-2 py-0.5 text-[11px] font-bold text-on-gold shadow-lg">BU KAYIT</span>}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-danger" />Kritik</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-warn" />Majör</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-accent" />Minör</span>
        <span className="ms-auto">{p ? `Seçilen nokta: %${Math.round(p.x * 100)} · %${Math.round(p.y * 100)}` : 'Plana dokunarak yeri seçin'}</span>
      </div>
      <div className="flex gap-2">
        {skipHref && <a href={skipHref} className="btn-ghost flex-1">Pinsiz devam</a>}
        <button disabled={!p} className="btn-gold flex-[1.4]">{submitLabel}</button>
      </div>
    </form>
  );
}
