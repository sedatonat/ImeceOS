/** Raised dials and liquid gauges. No client code: movement is CSS only (globals.css, "Liquid relief"). */
const clamp = (n: number) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0));

/** Round dial: orange arc from 12 o'clock, hand, big value. Over the limit the arc turns red. */
export function Dial({ pct, value, label, size = 200, bad }: { pct: number; value: string; label?: string; size?: number; bad?: boolean }) {
  const p = clamp(pct), r = 80, c = 2 * Math.PI * r, a = (p / 100) * 2 * Math.PI;
  const up = p > 30 && p < 70; // the hand points down: the value moves to the top half
  return (
    <div className="relief shrink-0 rounded-full" style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" className="block h-full w-full" role="img" aria-label={`${label ?? ''} ${value}`.trim()}>
        <circle cx="100" cy="100" r={r} fill="none" strokeWidth="4" className="stroke-surface-2" />
        {[0, 90, 180, 270].map((d) => <path key={d} d="M100 12V28" transform={`rotate(${d} 100 100)`} strokeWidth="1.6" className="stroke-muted" />)}
        <g className={bad ? 'stroke-danger' : 'stroke-gold'}>
          {p > 0 && <circle cx="100" cy="100" r={r} fill="none" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(c * p) / 100} ${c}`} transform="rotate(-90 100 100)" className="dial-arc" style={{ ['--c' as any]: c }} />}
        </g>
        <circle cx={100 + r * Math.sin(a)} cy={100 - r * Math.cos(a)} r="6" className={bad ? 'fill-danger' : 'fill-gold'} />
        <path d="M100 100V36" strokeWidth="2" strokeLinecap="round" className="stroke-ink" transform={`rotate(${p * 3.6} 100 100)`} />
        <circle cx="100" cy="100" r="8" className="fill-surface" style={{ filter: 'drop-shadow(2px 3px 3px var(--lo)) drop-shadow(-1px -1px 2px var(--hi))' }} />
        <text x="100" y={up ? 70 : 146} textAnchor="middle" className="fill-ink text-[26px] font-semibold">{value}</text>
        {label && <text x="100" y={up ? 86 : 162} textAnchor="middle" className="fill-muted text-[11px]">{label}</text>}
      </svg>
    </div>
  );
}

/** Upright tube filled with orange liquid. */
export function Tube({ pct, h = 168, bad }: { pct: number; h?: number; bad?: boolean }) {
  return (
    <span aria-hidden className="pressed relative block w-14 shrink-0 overflow-hidden rounded-full" style={{ height: h }}>
      <span className={`liquid-fill ${bad ? 'is-bad' : ''}`} style={{ height: `${clamp(pct)}%` }}>
        <svg viewBox="0 0 120 10" preserveAspectRatio="none" className="liquid-wave"><path d="M0 5Q15 0 30 5T60 5T90 5T120 5V10H0Z" fill="currentColor" /></svg>
      </span>
    </span>
  );
}

/** Dark tile with drops that melt into each other; each drop is as large as its share. */
export function Drops({ parts }: { parts: number[] }) {
  const total = parts.reduce((a, n) => a + n, 0) || 1;
  const at = [[42, 44], [66, 58], [48, 74]];
  return (
    <div aria-hidden className="drops aspect-square w-full overflow-hidden rounded-[26px]">
      <svg viewBox="0 0 110 110" className="h-full w-full">
        <defs>
          <filter id="goo" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" /><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" /></filter>
          <radialGradient id="drop" cx=".35" cy=".3" r=".9"><stop offset="0" stopColor="#ffb48a" /><stop offset=".5" stopColor="#ff7f45" /><stop offset="1" stopColor="#f2611f" /></radialGradient>
        </defs>
        <g filter="url(#goo)" fill="url(#drop)">
          {parts.map((n, i) => n > 0 && <circle key={i} cx={at[i][0]} cy={at[i][1]} r={9 + 21 * Math.sqrt(n / total)} className={`drop-${i}`} />)}
          <circle cx="55" cy="55" r="9" className="drop-3" />
        </g>
      </svg>
    </div>
  );
}
