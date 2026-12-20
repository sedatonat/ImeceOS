'use client';
import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { unpackChart, type PackedChart } from '@/lib/orgchart-pack';
import { Bar, Pill, SDot } from '@/components/ui';
import type { Item, OrgNode } from '@/lib/orgchart';

// Node level ids come from lib/orgchart; these are their display labels.
const LEVELS = L({ Firma: 'Company', Grup: 'Group', Proje: 'Project', Departman: 'Department' });
const HEAD = L(['Company', 'Groups', 'Projects', 'Departments']);
const FILL = { ok: 'fill-ok', warn: 'fill-warn', danger: 'fill-danger', muted: 'fill-muted' };
const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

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

  const node = byId.get(sel) ?? nodes[0];
  const path: OrgNode[] = [];
  for (let n: OrgNode | undefined = node; n; n = n.parent ? byId.get(n.parent) : undefined) path.unshift(n);
  const cols = [[nodes[0]], ...path.map((p) => nodes.filter((n) => n.parent === p.id)).filter((c) => c.length)];

  // Crowded level: horizontally a new column opens beside it, vertically it splits into rows of five; both branch from a shared rail.
  const most = Math.max(...cols.map((c) => c.length));
  const PER = 5, ROW = 76, GUT = 132;
  const BW = 216; // one box size for every level, wide enough for the longest project and group names // vertical: boxes per row, row spacing, width of the level titles on the left
  const DOWN = 9, SUB = BW + 20, BUS = 34; // horizontal: boxes per column, side column spacing, height of the top rail
  const wide = cols.map((c) => (ver ? 1 : Math.ceil(c.length / DOWN)));
  const left = cols.map((_, l) => 10 + l * (BW + 52) + wide.slice(0, l).reduce((a, k) => a + (k - 1) * SUB, 0));
  const band = cols.map((c) => Math.ceil(c.length / PER) * ROW + 28); // vertical: height of each level
  const top = cols.map((_, l) => 4 + band.slice(0, l).reduce((a, x) => a + x, 0));
  const BH = 56;
  const W = ver ? GUT + Math.max(720, Math.min(most, PER) * (BW + 14)) : Math.max(896, left[cols.length - 1] + (wide[cols.length - 1] - 1) * SUB + BW + 10);
  const H = ver ? top[cols.length - 1] + band[cols.length - 1] : Math.max(480, Math.min(most, DOWN) * 68 + 60);
  const pos = new Map<string, [number, number]>();
  const col = new Map<string, number>();
  cols.forEach((c, l) => c.forEach((n, i) => {
    const inRow = Math.min(PER, c.length - Math.floor(i / PER) * PER);
    col.set(n.id, l);
    pos.set(n.id, ver ? [GUT + ((W - GUT) * ((i % PER) + 0.5)) / inRow - BW / 2, top[l] + 48 + Math.floor(i / PER) * ROW]
      : wide[l] > 1 ? [left[l] + Math.floor(i / DOWN) * SUB, 78 + (i % DOWN) * 68]
      : [left[l], ((H - 30) * (i + 0.5)) / c.length + 28]);
  }));
  // Vertical link: from the parent (or the foot of its frame) down to the level's rail, then into the box.
  const drop = (p: string, id: string) => {
    const [x, y] = pos.get(id)!, [fx, fy] = from(p);
    return `M${fx} ${fy}V${top[col.get(id)!] + 10}H${x + BW / 2}V${y - BH / 2}`;
  };
  // Horizontal link: in split columns the line runs along the rail above the boxes.
  const link = (p: string, id: string) => {
    const [px, py] = pos.get(p)!, [x, y] = pos.get(id)!;
    const l = col.get(id)!, from = wide[l - 1] > 1, to = wide[l] > 1;
    if (!from && !to) return `M${px + BW} ${py}C${(px + BW + x) / 2} ${py} ${(px + BW + x) / 2} ${y} ${x} ${y}`;
    const trunk = left[l] - 26;
    return `M${px + BW} ${py}H${from ? px + BW + 10 : trunk}V${BUS}H${to ? x - 10 : trunk}V${y}H${x}`;
  };
  const onPath = new Set(path.map((p) => p.id));
  // Vertical view: a level that needs several rows is framed, with one line into the frame instead of one per box.
  const wrapped = (l: number) => ver && cols[l].length > PER;
  const mid = (GUT - 6 + W - 4) / 2, foot = (l: number) => top[l] + band[l] - 8;
  const from = (p: string): [number, number] => (wrapped(col.get(p)!) ? [mid, foot(col.get(p)!)] : [pos.get(p)![0] + BW / 2, pos.get(p)![1] + BH / 2]);
  // Each level's title is an arrow spanning its column (horizontal) or its rows (vertical); dashed dividers run between levels.
  const edge = cols.map((_, l) => (l === 0 ? 0 : left[l] - 36));
  const end = left[cols.length - 1] + (wide[cols.length - 1] - 1) * SUB + BW + 10;
  const arrow = (l: number) => {
    const x0 = l === 0 ? 0 : edge[l] - 5, x1 = (l === cols.length - 1 ? end : edge[l + 1] - 5) - 9;
    return { x: (x0 + x1) / 2 + 4, y: 19, d: `M${x0} 3H${x1}L${x1 + 9} 15L${x1} 27H${x0}${l === 0 ? '' : `L${x0 + 9} 15`}Z` };
  };

  const downArrow = (l: number) => {
    const y0 = top[l] + 2, y1 = top[l] + band[l] - 11;
    return { x: 56, y: (y0 + y1) / 2 + 8, d: `M0 ${y0}${l === 0 ? '' : `L56 ${y0 + 9}`}L112 ${y0}V${y1}L56 ${y1 + 9}L0 ${y1}Z` };
  };

  return (
    <div className="grid items-start gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="card min-w-0 p-0">
        <div className="flex items-center justify-end gap-1 border-b border-border p-2" role="group" aria-label={tx('Chart orientation')}>
          {([[tx('Horizontal'), false], [tx('Vertical'), true]] as const).map(([t, v]) => (
            <button key={t} type="button" aria-pressed={ver === v} onClick={() => turn(v)} className={`rounded-lg px-3 py-1 text-[12px] font-medium ${ver === v ? 'bg-gold text-on-gold' : 'text-muted hover:text-ink'}`}>{t}</button>))}
        </div>
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto w-full min-w-[600px] sm:min-w-0" style={{ minWidth: !ver && wide.some((k) => k > 1) ? Math.round(W * 0.75) : undefined, maxHeight: `min(${Math.round(H * 1.15)}px, calc(100vh - 220px))` }} role="group" aria-label={tx('Organisation chart')}>
            {cols.map((_, l) => {
              const a = ver ? downArrow(l) : arrow(l), on = l === path.length - 1;
              return (
                <g key={l}>
                  {l > 0 && <path d={ver ? `M${GUT - 10} ${top[l]}H${W - 4}` : `M${edge[l]} 34V${H - 4}`} className="stroke-border" strokeDasharray="2 5" />}
                  <path d={a.d} className={on ? 'fill-gold' : 'fill-surface-2'} />
                  <text x={a.x} y={a.y} textAnchor="middle" className={`text-[10px] font-semibold tracking-widest ${on ? 'fill-on-gold' : 'fill-ink'}`}>{HEAD[l]}</text>
                </g>);
            })}
            {cols.map((c, l) => {
              if (!l || !wrapped(l)) return null;
              const [fx, fy] = from(c[0].parent!), hot = c.some((n) => onPath.has(n.id));
              return (
                <g key={`f${l}`} fill="none">
                  <path d={`M${GUT - 6} ${top[l] + 14}H${W - 4}V${foot(l)}H${GUT - 6}Z`} className="stroke-border" />
                  <path d={`M${fx} ${fy}V${top[l] + 6}H${mid}V${top[l] + 14}`} className={hot ? 'stroke-gold' : 'stroke-border'} strokeWidth={hot ? 2 : 1.2} />
                </g>);
            })}
            {[...pos].filter(([id]) => !wrapped(col.get(id)!)).sort(([a], [b]) => Number(onPath.has(a)) - Number(onPath.has(b))).map(([id]) => {
              const p = byId.get(id)!.parent; if (!p) return null;
              const d = ver ? drop(p, id) : link(p, id);
              return <path key={id} d={d} fill="none" strokeLinejoin="round" className={onPath.has(id) ? 'stroke-gold' : 'stroke-border'} strokeWidth={onPath.has(id) ? 2 : 1.2} />;
            })}
            {[...pos].map(([id, [x, y]]) => {
              const n = byId.get(id)!;
              // Rank: the company has a double frame, a group two sheets behind it, a project one, a department none.
              const company = n.level === 'Firma', sheets = n.level === 'Grup' ? [9, 5] : n.level === 'Proje' ? [5] : [];
              return (
                <g key={id} role="button" tabIndex={0} aria-pressed={id === node.id} aria-label={`${LEVELS[n.level]} ${n.title}`} className="group cursor-pointer outline-none"
                  onClick={() => setSel(id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(id); } }}>
                  {company && <rect x={x - 9} y={y - BH / 2 - 9} width={BW + 18} height={BH + 18} rx={0} className="fill-surface stroke-gold" strokeWidth={2} />}
                  {sheets.map((k) => <rect key={k} x={x + k} y={y - BH / 2 - k} width={BW - k * 2} height={BH} rx={0} className="fill-surface stroke-border" />)}
                  <rect x={x} y={y - BH / 2} width={BW} height={BH} rx={0} className={`fill-surface group-hover:stroke-gold group-focus-visible:stroke-gold ${company || id === node.id ? 'stroke-gold' : 'stroke-border'}`} strokeWidth={company || id === node.id ? 2 : 1} />
                  <circle cx={x + 14} cy={y - 8} r={4.5} className={FILL[n.tone]} />
                  <text x={x + 26} y={y - 4} className="fill-ink text-[13px] font-medium">{cut(n.title, 28)}</text>
                  <text x={x + 26} y={y + 15} className="fill-muted text-[11px]">{cut(n.line, 32)}</text>
                </g>);
            })}
          </svg>
        </div>
        <Legend />
      </div>
      <Card node={node} path={path} go={setSel} />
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
    <div className="flex justify-end border-t border-border p-3">
      <dl aria-label={tx('Legend')} className="space-y-1 rounded-xl border border-border bg-surface-2/40 px-3 py-2 text-[12px]">
        {rows.map(([dot, name, text]) => (
          <div key={name} className="flex items-start gap-2">
            <span aria-hidden className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
            <dt className="shrink-0 font-semibold">{name}</dt>
            <dd className="text-muted">{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Dashboard card of the selected level. */
function Card({ node, path, go }: { node: OrgNode; path: OrgNode[]; go: (id: string) => void }) {
  return (
    <aside aria-live="polite" className="card min-w-0 overflow-hidden p-0 xl:max-h-[calc(100vh-130px)] xl:overflow-y-auto">
      <div className="border-b border-border p-4">
        <p className="flex flex-wrap items-center gap-1 text-[12px] text-muted">
          {path.slice(0, -1).map((p) => <span key={p.id} className="flex items-center gap-1"><button type="button" onClick={() => go(p.id)} className="text-gold hover:underline">{p.title}</button>›</span>)}
          <span>{LEVELS[node.level]}</span>
        </p>
        <div className="mt-2 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[20px] font-semibold leading-tight">{node.title}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted"><Pill tone={node.tone}>{node.status}</Pill>{node.level !== 'Departman' && <span>{node.line}</span>}</div>
          </div>
        </div>
      </div>
      <div className="space-y-4 p-4">
        {node.status === tx('No access') && <p className="text-[13px] text-muted">{tx('You are not allowed to see the figures on this dashboard. Ask your administrator if needed.')}</p>}
        {node.budget && <Gauge b={node.budget} />}
        {node.tiles.length > 0 && (
          <div className="grid grid-cols-2 gap-x-4">{node.tiles.map((t) => (
            <div key={t.l} className="border-t border-border py-2">
              <p className={`big-fig text-[34px] ${t.tone === 'danger' ? 'text-danger' : t.tone === 'warn' ? 'text-warn' : ''}`}>{t.v}</p>
              <p className="mt-1 text-[12px] text-muted">{t.l}</p>
            </div>))}
          </div>)}
        <Health items={node.lists.flatMap((l) => l.items).filter((i) => i.node)} />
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
  const cls = 'block w-full rounded-lg px-1 py-2 text-start hover:bg-surface-2/60';
  return it.node ? <button type="button" onClick={() => go(it.node!)} className={cls}>{body}</button> : <Link href={it.href ?? '#'} className={cls}>{body}</Link>;
}

const TICK = { ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger', muted: 'bg-gold' };
/** Flat bar: the filled part uses the status colour. */
function Ticks({ pct, tone = 'muted' }: { pct: number; tone?: keyof typeof TICK }) {
  return (
    <span aria-hidden className="mt-1.5 block h-1.5 bg-surface-2">
      <span className={`block h-full ${TICK[tone]}`} style={{ width: `${Math.min(pct, 100)}%` }} />
    </span>
  );
}

/** Half ring: budget usage; actual, target and remaining below. */
function Gauge({ b }: { b: NonNullable<OrgNode['budget']> }) {
  const tone = b.pct > 100 ? 'text-danger' : b.pct > 90 ? 'text-warn' : 'text-gold';
  return (
    <div className="border-t border-ink pt-3">
      <p className="text-[12px] text-muted">{tx('Budget usage')}</p>
      <p className={`big-fig mt-1 text-[52px] ${tone}`}>{tx('{n}%', { n: b.pct })}</p>
      <span aria-hidden className="mt-2 block h-1.5 bg-surface-2"><span className={`block h-full ${b.pct > 100 ? 'bg-danger' : b.pct > 90 ? 'bg-warn' : 'bg-gold'}`} style={{ width: `${Math.min(b.pct, 100)}%` }} /></span>
      <dl className="mt-3 grid grid-cols-3 gap-2">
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
    <div className="rounded-2xl border border-border p-3">
      <p className="text-[12px] font-medium text-muted">{tx('Health summary')}</p>
      <p className="text-[28px] font-semibold leading-tight tabular-nums">{items.length}</p>
      <div className="mt-2 grid grid-cols-3 gap-2">{parts.map(([label, tone]) => {
        const n = items.filter((i) => i.tone === tone).length;
        return (
          <div key={tone}>
            <p className="text-[12px] font-medium">{label}</p>
            <p className="text-[11px] text-muted">{n} · {tx('{n}%', { n: Math.round((n / items.length) * 100) })}</p>
            <div className={`mt-2 h-2.5 rounded ${n ? TICK[tone] : 'bg-surface-2'}`} />
          </div>);
      })}</div>
    </div>
  );
}
