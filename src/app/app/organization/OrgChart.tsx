'use client';
import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { HardHat, PanelRightClose, PanelRightOpen, User } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { unpackChart, type PackedChart } from '@/lib/orgchart-pack';
import { Pill, SDot } from '@/components/ui';
import { useRadius } from '@/components/useRadius';
import { LiquidPill } from '@/components/Liquid';
import { Dial, Drops, Tube } from '@/components/LiquidParts';
import type { Item, OrgNode } from '@/lib/orgchart';
import { fmtNum } from '@/lib/format';

const n0 = (v: number) => fmtNum(v, 0);

// Node level ids come from lib/orgchart; these are their display labels.
const LEVELS = L({ Firma: 'Company', Grup: 'Group', Proje: 'Project', Departman: 'Department', Modul: 'Module' });
const HEAD = L(['Company', 'Groups', 'Projects', 'Departments', 'Modules']);
const FILL = { ok: 'fill-ok', warn: 'fill-warn', danger: 'fill-danger', muted: 'fill-muted' };
const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
// SVG text does not wrap. Widths are estimated from the letters, so that server and browser break a name at the same place.
const wide = (c: string) => (/[ il.,:;'|!Iİjt()-]/.test(c) ? 0.33 : /[mwMW@%]/.test(c) ? 0.86 : /[A-ZÇĞÖŞÜ&]/.test(c) ? 0.68 : /[fr]/.test(c) ? 0.42 : 0.57);
const textW = (t: string, px: number) => [...t].reduce((a, c) => a + wide(c) * px, 0);
/** A name on at most two lines; only a second line that is still too long is cut. */
function twoLines(t: string, px: number, max: number): string[] {
  if (textW(t, px) <= max) return [t];
  const words = t.split(' ');
  let n = 1;
  while (n < words.length && textW(words.slice(0, n + 1).join(' '), px) <= max) n++;
  const fit = (x: string) => { if (textW(x, px) <= max) return x; let k = x.length; while (k > 1 && textW(`${x.slice(0, k)}…`, px) > max) k--; return `${x.slice(0, k).trimEnd()}…`; };
  return [fit(words.slice(0, n).join(' ')), ...(n < words.length ? [fit(words.slice(n).join(' '))] : [])];
}

/** Right-angled connector with rounded elbows through the given points. */
function elbow(...pts: [number, number][]) {
  let d = `M${pts[0]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const u = Math.hypot(b[0] - a[0], b[1] - a[1]), v = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r = Math.min(10, u / 2, v / 2);
    if (!r) continue;
    d += `L${b[0] + ((a[0] - b[0]) * r) / u},${b[1] + ((a[1] - b[1]) * r) / u}Q${b} ${b[0] + ((c[0] - b[0]) * r) / v},${b[1] + ((c[1] - b[1]) * r) / v}`;
  }
  return `${d}L${pts[pts.length - 1]}`;
}

export default function OrgChart({ chart, initial = 'f' }: { chart: PackedChart; initial?: string }) {
  const nodes = useMemo(() => unpackChart(chart), [chart]);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // The selection is kept in the address bar (?sec=…): the side menu and the chart show the same level.
  const sec = useSearchParams().get('sec') ?? initial;
  const [sel, setSelected] = useState(() => (byId.has(sec) ? sec : 'f'));
  const setSel = (id: string) => { setSelected(id); window.history.replaceState(null, '', `?sec=${encodeURIComponent(id)}`); };
  useEffect(() => {
    if (byId.has(sec)) { setSelected(sec); return; }
    const depth = ['duzey-firma', 'duzey-grup', 'duzey-proje', 'duzey-departman'].indexOf(sec);
    if (depth < 0) return;
    // A level was picked in the menu: go up from the open branch, or down through the first children.
    setSelected((cur) => {
      const line: string[] = [];
      for (let n = byId.get(cur); n; n = n.parent ? byId.get(n.parent) : undefined) line.unshift(n.id);
      while (line.length <= depth) { const kid = nodes.find((n) => n.parent === line[line.length - 1]); if (!kid) break; line.push(kid.id); }
      return line[Math.min(depth, line.length - 1)];
    });
  }, [sec]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ver, setVer] = useState(true);
  useEffect(() => { try { setVer(localStorage.getItem('org-yon') !== 'y'); } catch {} }, []);
  const turn = (v: boolean) => { setVer(v); try { localStorage.setItem('org-yon', v ? 'd' : 'y'); } catch {} };

  // The summary panel: closed on small screens until opened; what the person last chose is remembered.
  const [panel, setPanel] = useState<boolean | null>(null); // null: nothing chosen, the screen width decides (in CSS, so it does not flash)
  useEffect(() => { try { const v = localStorage.getItem('org-panel'); if (v) setPanel(v === '1'); } catch {} }, []);
  const show = (v: boolean) => { setPanel(v); try { localStorage.setItem('org-panel', v ? '1' : '0'); } catch {} };

  // Horizontally a branch opens to the right, often outside the visible part: move there.
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!ver) view.current?.scrollTo({ left: view.current.scrollWidth, behavior: 'smooth' }); }, [sel, ver]);

  const node = byId.get(sel) ?? nodes[0];
  const path: OrgNode[] = [];
  for (let n: OrgNode | undefined = node; n; n = n.parent ? byId.get(n.parent) : undefined) path.unshift(n);
  const cols = [[nodes[0]], ...path.map((p) => nodes.filter((n) => n.parent === p.id)).filter((c) => c.length)];

  // Crowded level: horizontally a new column opens beside it, vertically it splits into rows of five; both branch from a shared rail.
  const most = Math.max(...cols.map((c) => c.length));
  const PER = 5, ROW = 88, GUT = 132;
  const BW = 248; // one box size for every level, wide enough for the longest project and group names // vertical: boxes per row, row spacing, width of the level titles on the left
  const DOWN = 9, SUB = BW + 20, BUS = 34; // horizontal: boxes per column, side column spacing, height of the top rail
  const wide = cols.map((c) => (ver ? 1 : Math.ceil(c.length / DOWN)));
  const left = cols.map((_, l) => 10 + l * (BW + 52) + wide.slice(0, l).reduce((a, k) => a + (k - 1) * SUB, 0));
  const band = cols.map((c) => Math.ceil(c.length / PER) * ROW + 28); // vertical: height of each level
  const top = cols.map((_, l) => 4 + band.slice(0, l).reduce((a, x) => a + x, 0));
  const BH = 68;
  const W = ver ? GUT + Math.max(720, Math.min(most, PER) * (BW + 14)) : Math.max(896, left[cols.length - 1] + (wide[cols.length - 1] - 1) * SUB + BW + 10);
  const H = ver ? top[cols.length - 1] + band[cols.length - 1] : Math.max(480, Math.min(most, DOWN) * 80 + 60);
  const pos = new Map<string, [number, number]>();
  const col = new Map<string, number>();
  cols.forEach((c, l) => c.forEach((n, i) => {
    const inRow = Math.min(PER, c.length - Math.floor(i / PER) * PER);
    col.set(n.id, l);
    pos.set(n.id, ver ? [GUT + ((W - GUT) * ((i % PER) + 0.5)) / inRow - BW / 2, top[l] + 48 + Math.floor(i / PER) * ROW]
      : wide[l] > 1 ? [left[l] + Math.floor(i / DOWN) * SUB, 78 + (i % DOWN) * 80]
      : [left[l], ((H - 30) * (i + 0.5)) / c.length + 28]);
  }));
  // Vertical link: from the parent (or the foot of its frame) down to the level's rail, then into the box.
  const drop = (p: string, id: string) => {
    const [x, y] = pos.get(id)!, [fx, fy] = from(p);
    const rail = top[col.get(id)!] + 10;
    return elbow([fx, fy], [fx, rail], [x + BW / 2, rail], [x + BW / 2, y - BH / 2]);
  };
  // Horizontal link: in split columns the line runs along the rail above the boxes.
  const link = (p: string, id: string) => {
    const [px, py] = pos.get(p)!, [x, y] = pos.get(id)!;
    const l = col.get(id)!, from = wide[l - 1] > 1, to = wide[l] > 1;
    const half = (px + BW + x) / 2;
    if (!from && !to) return elbow([px + BW, py], [half, py], [half, y], [x, y]);
    const trunk = left[l] - 26;
    const out = from ? px + BW + 10 : trunk, into = to ? x - 10 : trunk;
    return elbow([px + BW, py], [out, py], [out, BUS], [into, BUS], [into, y], [x, y]);
  };
  const onPath = new Set(path.map((p) => p.id));
  // Vertical view: a level that needs several rows is framed, with one line into the frame instead of one per box.
  const wrapped = (l: number) => ver && cols[l].length > PER;
  const mid = (GUT - 6 + W - 4) / 2, foot = (l: number) => top[l] + band[l] - 8;
  const from = (p: string): [number, number] => (wrapped(col.get(p)!) ? [mid, foot(col.get(p)!)] : [pos.get(p)![0] + BW / 2, pos.get(p)![1] + BH / 2]);
  // Each level's title is an arrow spanning its column (horizontal) or its rows (vertical); dashed dividers run between levels.
  const edge = cols.map((_, l) => (l === 0 ? 0 : left[l] - 36));
  const end = left[cols.length - 1] + (wide[cols.length - 1] - 1) * SUB + BW + 10;
  const rad = useRadius();
  // Level titles: a raised pill beside (vertical) or above (horizontal) the level; the open level is orange.
  const pill = (l: number) => {
    if (ver) { const h = band[l] - 24; return { x: 6, y: top[l] + 14, w: 100, h, r: rad.btn }; }
    const x = l === 0 ? left[0] : edge[l] + 6, x1 = l === cols.length - 1 ? end : edge[l + 1] - 14;
    return { x, y: 3, w: x1 - x, h: 24, r: rad.inner };
  };

  return (
    <div className={`grid items-start gap-4 p-4 sm:p-6 ${PANEL[panel === null ? 'auto' : panel ? 'open' : 'shut'].grid}`}>
      <div className="card min-w-0 p-0">
        <div className="flex justify-end p-4 pb-0"><div className="seg relative" role="group" aria-label={tx('Chart orientation')}>
          <LiquidPill target=".on" />
          {([[tx('Horizontal'), false], [tx('Vertical'), true]] as const).map(([t, v]) => (
            <button key={t} type="button" aria-pressed={ver === v} onClick={() => turn(v)} className={`!px-4 !py-1.5 font-medium ${ver === v ? 'on !text-on-gold' : 'hover:text-ink'}`}>{t}</button>))}
        </div></div>
        <div ref={view} className="overflow-x-auto p-4">
          <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto w-full min-w-[600px] overflow-visible sm:min-w-0" style={{ minWidth: !ver && wide.some((k) => k > 1) ? Math.round(W * 0.75) : undefined, maxHeight: `min(${H}px, calc(100vh - 220px))` }} role="group" aria-label={tx('Organisation chart')}>
            <defs>
              <filter id="rise" x="-15%" y="-40%" width="130%" height="190%">
                <feDropShadow dx="-4" dy="-4" stdDeviation="4" style={{ floodColor: 'var(--hi)' }} />
                <feDropShadow dx="5" dy="6" stdDeviation="6" style={{ floodColor: 'var(--lo)' }} />
              </filter>
              <linearGradient id="tang" x1="0" y1="0" x2=".2" y2="1"><stop offset="0" stopColor="rgb(255 139 84)" /><stop offset=".5" stopColor="rgb(var(--c-gold))" /><stop offset="1" stopColor="rgb(var(--c-gold-soft))" /></linearGradient>
            </defs>
            {cols.map((_, l) => {
              const a = pill(l), on = l === path.length - 1;
              return (
                <g key={l}>
                  <rect x={a.x} y={a.y} width={a.w} height={a.h} rx={a.r} filter="url(#rise)" className="fill-surface" fill={on ? 'url(#tang)' : undefined} style={on ? { fill: 'url(#tang)' } : undefined} />
                  <text x={a.x + a.w / 2} y={a.y + a.h / 2 + 4} textAnchor="middle" className={`text-[11px] font-semibold ${on ? 'fill-on-gold' : 'fill-ink'}`}>{HEAD[l]}</text>
                </g>);
            })}
            {cols.map((c, l) => {
              if (!l || !wrapped(l)) return null;
              const [fx, fy] = from(c[0].parent!), hot = c.some((n) => onPath.has(n.id));
              return (
                <g key={`f${l}`} fill="none">
                  <rect x={GUT - 6} y={top[l] + 14} width={W - GUT + 2} height={foot(l) - top[l] - 14} rx={rad.panel} className="stroke-border" />
                  <path d={elbow([fx, fy], [fx, top[l] + 6], [mid, top[l] + 6], [mid, top[l] + 14])} className={hot ? 'stroke-gold' : 'stroke-border'} strokeWidth={hot ? 2.5 : 1.5} />
                </g>);
            })}
            {[...pos].filter(([id]) => !wrapped(col.get(id)!)).sort(([a], [b]) => Number(onPath.has(a)) - Number(onPath.has(b))).map(([id]) => {
              const p = byId.get(id)!.parent; if (!p) return null;
              const d = ver ? drop(p, id) : link(p, id);
              return <path key={id} d={d} fill="none" className={onPath.has(id) ? 'stroke-gold' : 'stroke-border'} strokeWidth={onPath.has(id) ? 2.5 : 1.5} />;
            })}
            {[...pos].map(([id, [x, y]]) => {
              const n = byId.get(id)!;
              // The company is set apart by a double frame.
              const company = n.level === 'Firma';
              // The right side holds the head count: the total, and below it office staff and workers with their icons.
              const R = x + BW - 12, total = n.people ? n0(n.people.staff + n.people.worker) : '';
              const staff = n.people ? n0(n.people.staff) : '', worker = n.people ? n0(n.people.worker) : '';
              const hat = R - textW(worker, 11.5) - 14, person = hat - 6 - textW(staff, 11.5) - 14;
              const arrow = n.level === 'Departman' && nodes.some((k) => k.parent === id) ? 18 : 0;
              const room = (n.people ? Math.min(person, R - textW(total, 20) - arrow) - 8 : R - arrow) - (x + 26);
              const name = twoLines(n.title, 13, room);
              // A short name leaves a line free for a long second text ("Procurement · Logistics · WMS").
              let under = twoLines(n.line, 11, room);
              if (name.length > 1 && under.length > 1) under = [`${under[0].replace(/[ ·…]+$/, '')}…`];
              const up = name.length + under.length > 2 ? 10 : 0, gap = name.length > 1 ? 21 : 19;
              const counts = n.people ? `${tx('{n} staff', { n: staff })} · ${tx('{n} workers', { n: worker })}` : '';
              return (
                <g key={id} role="button" tabIndex={0} aria-pressed={id === node.id} aria-label={`${LEVELS[n.level]} ${n.title}${counts ? `, ${counts}` : ''}`} className="group cursor-pointer outline-none"
                  onClick={() => setSel(id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(id); } }}>
                  {company && <rect x={x - 9} y={y - BH / 2 - 9} width={BW + 18} height={BH + 18} rx={rad.card + 4} className="fill-none stroke-gold" strokeWidth={id === node.id ? 2.5 : 1.5} />}
                  <g className={company ? 'ink' : undefined}>
                  <rect x={x} y={y - BH / 2} width={BW} height={BH} rx={rad.card} filter="url(#rise)" className={`fill-surface group-hover:stroke-gold group-focus-visible:stroke-gold ${(id === node.id || (onPath.has(id) && wrapped(col.get(id)!))) && !company ? 'stroke-gold' : 'stroke-transparent'}`} strokeWidth={2.5} />
                  <title>{[n.title, n.line, counts].filter(Boolean).join(' · ')}</title>
                  <circle cx={x + 14} cy={y - 8 - up} r={4.5} className={FILL[n.tone]} />
                  {name.map((l, k) => <text key={k} x={x + 26} y={y - 4 - up + k * 16} className="fill-ink text-[13px] font-medium">{l}</text>)}
                  {under.map((l, k) => <text key={k} x={x + 26} y={y - 4 - up + (name.length - 1) * 16 + gap + k * 14} className="fill-muted text-[11px]">{l}</text>)}
                  {n.people && <>
                    <text x={R} y={y - 2} textAnchor="end" className="fill-ink text-[19px] font-semibold tabular-nums">{total}</text>
                    <User x={person} y={y + 7} size={11} aria-hidden className="text-ink" strokeWidth={2.4} />
                    <text x={hat - 6} y={y + 16} textAnchor="end" className="fill-ink text-[11px] font-semibold tabular-nums">{staff}</text>
                    <HardHat x={hat} y={y + 7} size={11} aria-hidden className="text-gold" strokeWidth={2.4} />
                    <text x={R} y={y + 16} textAnchor="end" className="fill-gold text-[11px] font-semibold tabular-nums">{worker}</text>
                  </>}
                  {/* A department with modules under it shows an arrow: down when they are open. */}
                  {n.level === 'Departman' && nodes.some((k) => k.parent === id) && <path d={onPath.has(id) ? `M${x + BW - 24 - (n.people ? textW(total, 20) + 8 : 0)},${y - 11}l5,5l5,-5` : `M${x + BW - 21 - (n.people ? textW(total, 20) + 8 : 0)},${y - 13}l5,5l-5,5`} fill="none" className="stroke-ink" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
                  </g>
                </g>);
            })}
          </svg>
        </div>
        <Legend />
      </div>
      <Card node={node} path={path} go={setSel} className={PANEL[panel === null ? 'auto' : panel ? 'open' : 'shut'].card} close={() => show(false)} />
      <button type="button" onClick={() => show(true)} aria-expanded={false} aria-label={tx('Open summary')} title={tx('Open summary')}
        className={`card ink flex min-w-0 items-center gap-3 !p-3 text-start xl:flex-col ${PANEL[panel === null ? 'auto' : panel ? 'open' : 'shut'].tab}`}>
        <PanelRightOpen size={18} aria-hidden className="shrink-0 text-gold" />
        <SDot tone={node.tone} />
        <span className="min-w-0 truncate text-[13px] font-semibold xl:max-h-[50vh] xl:[writing-mode:vertical-rl]">{node.title}</span>
      </button>
    </div>
  );
}

/** What the colours mean; the thresholds are those of lib/portfolio and lib/orgchart. */
function Legend() {
  const rows: [string, string, string][] = [
    ['bg-ok', tx('Healthy'), tx('No overrun or delay')],
    ['bg-warn', tx('At risk'), tx('Budget above 90%, an overdue NCR or orders waiting for approval')],
    ['bg-danger', tx('Critical'), tx('Budget exceeded, 3 or more overdue NCRs (in Quality: any) or a mismatched invoice')],
    ['bg-muted', tx('Grey'), tx('Company-wide module or no permission')],
    ['border-2 border-gold', tx('Bold frame'), tx('Selected branch')],
  ];
  return (
    <div className="flex justify-end p-4 pt-0">
      <dl aria-label={tx('Legend')} className="pressed space-y-1 rounded-3xl px-5 py-3 text-[12px]">
        {rows.map(([dot, name, text]) => (
          <div key={name} className="flex items-start gap-2">
            <span aria-hidden className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
            <dt className="shrink-0 font-semibold">{name}</dt>
            <dd className="text-muted">{text}</dd>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <User size={12} aria-hidden className="shrink-0" />
          <dt className="shrink-0 font-semibold">{tx('Staff')}</dt>
          <HardHat size={12} aria-hidden className="ms-2 shrink-0 text-gold" />
          <dd className="font-semibold">{tx('Workers')}</dd>
        </div>
      </dl>
    </div>
  );
}

const WIDE = 'xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_420px]', SLIM = 'xl:grid-cols-[minmax(0,1fr)_3.5rem]';
const PANEL = {
  auto: { grid: `${SLIM} min-[1800px]:grid-cols-[minmax(0,1fr)_420px]`, card: 'hidden min-[1800px]:block', tab: 'min-[1800px]:hidden' },
  open: { grid: WIDE, card: '', tab: 'hidden' },
  shut: { grid: SLIM, card: 'hidden', tab: '' },
};

/** Dashboard card of the selected level. */
function Card({ node, path, go, className, close }: { node: OrgNode; path: OrgNode[]; go: (id: string) => void; className: string; close: () => void }) {
  return (
    <aside aria-live="polite" className={`card ink min-w-0 overflow-hidden p-0 xl:max-h-[calc(100vh-130px)] xl:overflow-y-auto ${className}`}>
      <div className="p-5 pb-0">
        <p className="flex flex-wrap items-center gap-1 text-[12px] text-muted">
          {path.slice(0, -1).map((p) => <span key={p.id} className="flex items-center gap-1"><button type="button" onClick={() => go(p.id)} className="text-gold hover:underline">{p.title}</button>›</span>)}
          <span>{LEVELS[node.level]}</span>
          <button type="button" onClick={close} aria-label={tx('Close summary')} title={tx('Close summary')} className="-my-1 ms-auto p-1 text-muted hover:text-ink"><PanelRightClose size={16} aria-hidden /></button>
        </p>
        <div className="mt-2 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[28px] font-semibold leading-tight">{node.title}</h2>
            <div className="pressed mt-3 flex flex-wrap items-center gap-2 rounded-xl px-2.5 py-2 text-[12px] text-muted"><Pill tone={node.tone}>{node.status}</Pill>{node.level !== 'Departman' && node.level !== 'Modul' && <span>{node.line}</span>}</div>
          </div>
        </div>
      </div>
      <div className="space-y-5 p-5">
        {node.status === tx('No access') && <p className="text-[13px] text-muted">{tx('You are not allowed to see the figures on this dashboard. Ask your administrator if needed.')}</p>}
        {node.budget && <Gauge b={node.budget} health={node.lists.flatMap((l) => l.items).filter((i) => i.node)} />}
        {node.tiles.length > 0 && (
          <div className="grid grid-cols-2 gap-3">{node.tiles.map((t) => (
            <div key={t.l} className="relief-sm rounded-3xl p-4">
              <p className={`big-fig text-[34px] ${t.tone === 'danger' ? 'text-danger' : t.tone === 'warn' ? 'text-warn' : ''}`}>{t.v}</p>
              <p className="mt-1 text-[12px] text-muted">{t.l}</p>
            </div>))}
          </div>)}
        {!node.budget && <Health items={node.lists.flatMap((l) => l.items).filter((i) => i.node)} />}
        {node.lists.map((l) => (
          <section key={l.title}>
            <h3 className="kicker">{l.title}</h3>
            {l.items.length === 0 ? <p className="mt-1 text-[12px] text-muted">{l.empty}</p> : (
              <ul className="mt-1 divide-y divide-border/70">{l.items.map((it, i) => <li key={i}><Row it={it} go={go} /></li>)}</ul>)}
          </section>))}
        {node.link && <Link href={node.link.href} className="btn-gold block w-full text-center">{node.link.label} →</Link>}
      </div>
    </aside>
  );
}

function Row({ it, go }: { it: Item; go: (id: string) => void }) {
  const body = (
    <>
      <span className="flex items-center gap-2">
        {it.tone && <SDot tone={it.tone} />}
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{it.label}</span>
        <span className="shrink-0 text-[12px] tabular-nums text-muted">{it.right}</span>
      </span>
      {it.sub && <span className="block truncate text-[12px] text-muted">{it.sub}</span>}
      {it.pct != null && <Ticks pct={it.pct} tone={it.tone} />}
    </>
  );
  const cls = 'block w-full rounded-xl px-2 py-2 text-start hover:bg-surface-2/60';
  return it.node ? <button type="button" onClick={() => go(it.node!)} className={cls}>{body}</button> : <Link href={it.href ?? '#'} className={cls}>{body}</Link>;
}

const TICK = { ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger', muted: 'bg-gold' };
/** Flat bar: the filled part uses the status colour. */
function Ticks({ pct, tone = 'muted' }: { pct: number; tone?: keyof typeof TICK }) {
  return (
    <span aria-hidden className="track mt-1.5 block h-2 overflow-hidden rounded-full">
      <span className={`block h-full rounded-full ${TICK[tone]}`} style={{ width: `${Math.min(pct, 100)}%` }} />
    </span>
  );
}

/** Budget usage on a dial, health of the sub-units as drops; actual, target and remaining below. */
function Gauge({ b, health }: { b: NonNullable<OrgNode['budget']>; health: Item[] }) {
  const n = (t: string) => health.filter((i) => i.tone === t).length;
  const parts = [n('ok'), n('warn'), n('danger')], known = parts[0] + parts[1] + parts[2] > 0;
  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <Dial pct={b.pct} value={tx('{n}%', { n: b.pct })} label={tx('Budget usage')} size={196} bad={b.pct > 100} />
        {known ? (
          <div className="min-w-0 flex-1">
            <Drops parts={parts} />
            <dl aria-label={tx('Health summary')} className="mt-2 space-y-0.5 text-[12px]">
              {([[tx('Healthy'), 'bg-ok'], [tx('At risk'), 'bg-warn'], [tx('Critical'), 'bg-danger']] as const).map(([l, c], i) => (
                <div key={l} className="flex items-center gap-1.5"><span aria-hidden className={`h-2 w-2 rounded-full ${c}`} /><dt className="text-muted">{l}</dt><dd className="ms-auto font-semibold tabular-nums">{parts[i]}</dd></div>))}
            </dl>
          </div>) : <Tube pct={b.pct} bad={b.pct > 100} />}
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2">
        {([[tx('Actual'), b.spent], [tx('Target budget'), b.total], [tx('Remaining'), b.left]] as const).map(([k, v]) => (
          <div key={k} className="min-w-0"><dd className="truncate text-[14px] font-semibold tabular-nums" title={v}>{v}</dd><dt className="text-[11px] text-muted">{k}</dt></div>))}
      </dl>
    </div>
  );
}

/** Health summary of sub-units: Healthy / At risk / Critical (same names as the status pill). */
function Health({ items: all }: { items: Item[] }) {
  const items = all.filter((i) => i.tone !== 'muted');
  if (!items.length) return null;
  const parts = [[tx('Healthy'), 'ok'], [tx('At risk'), 'warn'], [tx('Critical'), 'danger']] as const;
  return (
    <div className="relief-sm rounded-3xl p-4">
      <p className="text-[12px] font-medium text-muted">{tx('Health summary')}</p>
      <p className="text-[28px] font-semibold leading-tight tabular-nums">{items.length}</p>
      <div className="mt-2 grid grid-cols-3 gap-2">{parts.map(([label, tone]) => {
        const n = items.filter((i) => i.tone === tone).length;
        return (
          <div key={tone}>
            <p className="text-[12px] font-medium">{label}</p>
            <p className="text-[11px] text-muted">{n} · {tx('{n}%', { n: Math.round((n / items.length) * 100) })}</p>
            <div className={`mt-2 h-2.5 rounded-full ${n ? TICK[tone] : 'bg-surface-2'}`} />
          </div>);
      })}</div>
    </div>
  );
}
