import DateField from '@/components/DateField';
import { cookies } from 'next/headers';
import Refresh from './Refresh';
import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Download, Search, SlidersHorizontal, RotateCcw, Settings2 } from 'lucide-react';
import { runGrid, gridCounts, countsInOne, gridColumns, cellText, parseRules, OPS, type GridDef, type Params } from '@/lib/grid';
import { Empty, FilterChips, Pill, StatusTabs, toneOf } from '@/components/ui';
import { tx, uiLocale } from '@/lib/tx';

const qs = (sp: Params, patch: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  Object.entries({ ...sp, ...patch }).forEach(([k, v]) => v && p.set(k, v));
  const s = p.toString();
  return s ? '?' + s : '?';
};

/** Free text: cut to one line, the whole of it shows under the pointer. */
const LONG = /^(title|description|notes|remarks|item_notes|delivery_(address|location))$/;

/**
 * List grid (UX Board round 44 · U-07):
 * status tabs + counts on top, quick search, removable filter chips;
 * the column filter row opens with "Filters"; sticky header; status columns as coloured pills.
 * Behaviour kept: click a column to sort, advanced search (AND/OR), page size, CSV.
 */
export default async function DataGrid({ supabase, def, sp, gridId, statusKey, emptyAction }: { supabase: SupabaseClient; def: GridDef; sp: Params; gridId?: string; statusKey?: string | false; emptyAction?: React.ReactNode }) {
  const stCol = statusKey === false ? undefined : def.columns.find((c) => c.key === (statusKey ?? 'status') && c.type === 'select' && c.options?.length);
  const picks = stCol && sp['f_' + stCol.key], known = !!stCol && countsInOne(def, sp, stCol.key) && (!picks || stCol.options!.some(([k]) => k === picks));
  const [{ rows, total: read, page, size, error }, counts] = await Promise.all([
    runGrid(supabase, def, sp, false, !known),
    stCol ? gridCounts(supabase, def, sp, stCol.key, stCol.options!.map(([k]) => k)) : Promise.resolve(null),
  ]);
  const total = known && counts ? (picks ? counts.by[picks] : counts.all) : read;
  const picked = (await cookies()).get(`grid_hide_${def.key}`)?.value;
  const { all, cols } = gridColumns(def, picked, sp);
  const pages = Math.max(1, Math.ceil(total / size));
  const from = total ? (page - 1) * size + 1 : 0, to = Math.min(page * size, total);
  const rules = parseRules(sp.adv);
  const sort = sp.s ?? def.defaultSort ?? cols[0].key;
  const dirAsc = sp.d ? sp.d === 'asc' : def.defaultDir === 'asc';
  const keep = Object.fromEntries(Object.entries(sp).filter(([k]) => !k.startsWith('f_') && !['p', 'adv', 'advop', 'ara', 'q'].includes(k)));
  const exportQs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
  exportQs.set('g', def.key);
  if (def.scope && def.base?.[def.scope]) exportQs.set('scope', def.base[def.scope]);

  // Active filters → chips (status shows in the tabs, not as a chip)
  const active = cols.filter((c) => sp['f_' + c.key] && c.key !== stCol?.key);
  const chips = [
    ...(sp.q ? [{ label: <>{tx('Search:')} <b>{sp.q}</b></>, href: qs(sp, { q: undefined, p: undefined }) }] : []),
    ...active.map((c) => ({ label: <>{c.label}: <b>{cellText(c, sp['f_' + c.key]) || sp['f_' + c.key]}</b></>, href: qs(sp, { ['f_' + c.key]: undefined, p: undefined }) })),
    ...(rules.length ? [{ label: <>{tx('Advanced:')} <b>{tx('{n} rules', { n: rules.length })}</b></>, href: qs(sp, { adv: undefined, advop: undefined, p: undefined }) }] : []),
  ];
  const showFilters = sp.fr === '1' || active.length > 0;
  const curSt = sp['f_' + (stCol?.key ?? '')] ?? '';

  return (
    <div className="space-y-3" id={gridId}>
      {stCol && counts && (
        <StatusTabs cur={curSt} href={(k) => qs(sp, { ['f_' + stCol.key]: k || undefined, p: undefined })}
          tabs={[{ k: '', l: tx('All'), n: counts.all }, ...stCol.options!.map(([k, l]) => ({ k, l, n: counts.by[k], tone: toneOf(k) }))]} />)}

      <div className="flex flex-wrap items-center gap-2">
        <form method="get" className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm">
          {Object.entries(sp).filter(([k, v]) => v && k !== 'q' && k !== 'p').map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Search size={15} className="text-muted" />
          <input name="q" defaultValue={sp.q ?? ''} placeholder={tx('Search in {title}…', { title: def.title })} className="w-full bg-transparent py-2 text-sm outline-none" />
        </form>
        <Link href={qs(sp, { fr: showFilters && sp.fr === '1' ? undefined : '1' })} scroll={false} className={`btn-ghost !py-2 ${showFilters ? 'border-gold/60 text-gold' : ''}`}><SlidersHorizontal size={14} />{tx('Filters')}{active.length ? ` · ${active.length}` : ''}</Link>
        <details className="relative">
          <summary className={`btn-ghost cursor-pointer list-none !py-2 ${rules.length ? 'border-gold/60 text-gold' : ''}`}>{tx('Advanced')}{rules.length ? ` · ${rules.length}` : ''}</summary>
          <AdvForm def={def} sp={sp} />
        </details>
        <span className="flex-1" />
        <span className="text-[12px] text-muted tabular-nums">{tx('{n} records', { n: total.toLocaleString(uiLocale()) })}</span>
        <Refresh />
        <a href={`/api/grid?${exportQs}&fmt=xlsx`} className="btn-ghost !py-2" title={tx('Excel with the visible filters')}><Download size={14} />Excel</a>
        <details className="relative">
          <summary className="btn-ghost cursor-pointer list-none !py-2" title={tx('List settings')}><Settings2 size={14} />{tx('Columns')} {cols.length}/{all.length}</summary>
          <form action="/api/grid/cols" method="get" className="absolute end-0 top-11 z-30 w-64 rounded-xl border border-border bg-surface p-3 text-[13px] shadow-xl">
            <input type="hidden" name="g" value={def.key} />
            <p className="kicker">{tx('Columns')}</p>
            <div className="mt-1 max-h-72 overflow-auto">{all.map((c) => <label key={c.key} className="flex items-center gap-2 py-0.5"><input type="checkbox" name="col" value={c.key} defaultChecked={cols.includes(c)} />{c.label}</label>)}</div>
            <div className="mt-2 flex flex-wrap gap-2"><button className="btn-gold !py-1">{tx('Apply')}</button>{cols.length < all.length && <button name="all" value="1" className="btn-ghost !py-1">{tx('Show all columns')}</button>}{def.first && picked && <button name="reset" value="1" className="btn-ghost !py-1">{tx('Back to the short list')}</button>}</div>
            <a href={`/api/grid?${exportQs}`} className="mt-2 block text-gold">{tx('Download as CSV')}</a>
          </form>
        </details>
      </div>
      <FilterChips chips={chips} clear={chips.length > 1 ? qs(keep, {}) : undefined} />

      {/* Phone: card list (U-13) */}
      <div className="space-y-2 sm:hidden">
        {rows.map((r, i) => {
          const c0 = cols[0], c1 = cols.find((c, k) => k > 0 && (!c.type || c.type === 'text'));
          const href = c0.href && Array.from(c0.href.matchAll(/\{(\w+)\}/g)).every((m) => r[m[1]] != null) ? c0.href.replace(/\{(\w+)\}/g, (_, k) => r[k] ?? '') : null;
          const st = stCol ? r[stCol.key] : null;
          const more = cols.filter((c) => c !== c0 && c !== c1 && c !== stCol && r[c.key] !== null && r[c.key] !== '' && r[c.key] !== undefined).slice(0, 4);
          const body = (<>
            <div className="flex items-center gap-2"><span className="code min-w-0 flex-1 truncate text-gold">{cellText(c0, r[c0.key])}</span>{st && <Pill tone={toneOf(st)}>{cellText(stCol!, st)}</Pill>}</div>
            {c1 && <p className="mt-1 line-clamp-2 text-[14px] font-medium">{cellText(c1, r[c1.key])}</p>}
            {more.length > 0 && <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-muted">{more.map((c) => <span key={c.key}>{c.label}: <span className="text-ink">{cellText(c, r[c.key])}</span></span>)}</p>}
          </>);
          return href ? <Link key={r.id ?? i} href={href} className="card block p-3 active:bg-surface-2">{body}</Link> : <div key={r.id ?? i} className="card p-3">{body}</div>;
        })}
        {!rows.length && <div className="card"><Empty compact title={chips.length || curSt ? tx('No records match the filter') : tx('No records yet')} action={emptyAction} /></div>}
        <div className="flex items-center justify-between text-[12px] text-muted"><span>{from}–{to} / {total}</span><span className="seg"><Link href={qs(sp, { p: String(Math.max(1, page - 1)) })} aria-label={tx('Previous page')}>‹</Link><span className="px-2 py-1">{page}/{pages}</span><Link href={qs(sp, { p: String(Math.min(pages, page + 1)) })} aria-label={tx('Next page')}>›</Link></span></div>
      </div>

      <div className="card hidden overflow-hidden sm:block">
        <form method="get" className="max-h-[calc(100vh-300px)] min-h-[200px] overflow-auto">
          {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
          {sp.q && <input type="hidden" name="q" value={sp.q} />}
          {stCol && curSt && !showFilters && <input type="hidden" name={'f_' + stCol.key} value={curSt} />}
          <table className="tbl tbl-sticky min-w-full">
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c.key} style={c.width ? { minWidth: c.width } : undefined} className={c.type === 'num' ? 'text-end' : ''}>
                    <Link href={qs(sp, { s: c.key, d: sort === c.key && dirAsc ? 'desc' : 'asc', p: undefined })} scroll={false} className={`hover:text-ink ${sort === c.key ? 'text-ink' : ''}`}>
                      {c.label}{sort === c.key ? (dirAsc ? ' ↑' : ' ↓') : ''}
                    </Link>
                  </th>
                ))}
              </tr>
              {showFilters && (
                <tr>
                  {cols.map((c) => (
                    <th key={c.key} className="!bg-surface-2 !py-1">
                      {c.type === 'select' || c.type === 'bool' ? (
                        <select name={'f_' + c.key} defaultValue={sp['f_' + c.key] ?? ''} className="input !px-1 !py-0.5 text-[11px] font-normal normal-case">
                          <option value="">{tx('All')}</option>
                          {(c.type === 'bool' ? [['true', tx('Yes')], ['false', tx('No')]] : c.options ?? []).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      ) : (
                        c.type === 'date' ? <DateField name={'f_' + c.key} defaultValue={sp['f_' + c.key] ?? ''} className="input !px-1 !py-0.5 text-[11px] font-normal normal-case" /> : <input name={'f_' + c.key} type="text" defaultValue={sp['f_' + c.key] ?? ''}
                          placeholder={c.type === 'num' ? '≥' : tx('contains')} className="input !px-1 !py-0.5 text-[11px] font-normal normal-case" />
                      )}
                    </th>
                  ))}
                </tr>)}
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id ?? i} className={r.deleted ? 'line-through opacity-50' : ''}>
                  {cols.map((c, ci) => {
                    const t = cellText(c, r[c.key]);
                    const href = c.href && Array.from(c.href.matchAll(/\{(\w+)\}/g)).every((m) => r[m[1]] != null) ? c.href.replace(/\{(\w+)\}/g, (_, k) => r[k] ?? '') : null;
                    const pill = c.type === 'select' && /status|urgency|result|severity/.test(c.key) && t;
                    return (
                      <td key={c.key} className={`whitespace-nowrap ${c.type === 'num' ? 'num' : ''} ${c.key.endsWith('number') ? 'code' : ''} ${(ci === 1 && !c.type) || LONG.test(c.key) ? 'max-w-[300px] truncate' : ''}`} title={(ci === 1 || LONG.test(c.key)) && t ? t : undefined}>
                        {pill ? <Pill tone={toneOf(r[c.key])}>{t}</Pill>
                          : href && t ? <Link href={href} className="font-medium text-gold hover:underline">{t}</Link>
                          : t || <span className="text-muted/60">—</span>}
                      </td>);
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <Empty title={error ? tx('The list could not be loaded') : chips.length || curSt ? tx('No records match the filter') : tx('No records yet')} text={error ? error : chips.length || curSt ? tx('Loosen or clear the filters.') : undefined}
            action={chips.length || curSt ? <Link href={qs(keep, {})} className="btn-ghost"><RotateCcw size={14} />{tx('Remove all filters')}</Link> : emptyAction} />}
          <button className="hidden">{tx('Apply filters')}</button>
        </form>
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2 text-[12px] text-muted">
          <span className="tabular-nums">{from.toLocaleString(uiLocale())}–{to.toLocaleString(uiLocale())} / {total.toLocaleString(uiLocale())}</span>
          <span className="flex-1" />
          <span>{tx('Row')}</span>
          <span className="seg">{[20, 50, 100, 250].map((n) => <Link key={n} href={qs(sp, { n: String(n), p: '1' })} scroll={false} className={size === n ? 'on' : ''}>{n}</Link>)}</span>
          <span className="seg">
            <Link href={qs(sp, { p: String(Math.max(1, page - 1)) })} scroll={false} aria-label={tx('Previous page')}>‹</Link>
            <span className="px-2 py-1 tabular-nums">{page} / {pages}</span>
            <Link href={qs(sp, { p: String(Math.min(pages, page + 1)) })} scroll={false} aria-label={tx('Next page')}>›</Link>
          </span>
        </div>
      </div>
    </div>
  );
}

function AdvForm({ def, sp }: { def: GridDef; sp: Params }) {
  const rules = parseRules(sp.adv);
  const rows = [...rules, ...Array(Math.max(0, 4 - rules.length)).fill({ c: '', o: 'cs', v: '' })].slice(0, 6);
  const keep = Object.fromEntries(Object.entries(sp).filter(([k]) => !['adv', 'advop', 'p'].includes(k) && !k.startsWith('r_')));
  return (
    <form action="/api/grid/adv" method="get" className="absolute start-0 top-11 z-30 w-[min(560px,90vw)] rounded-xl border border-border bg-surface p-3 shadow-xl">
      <input type="hidden" name="back" value={'?' + new URLSearchParams(Object.entries(keep).filter(([, v]) => v) as [string, string][]).toString()} />
      <div className="mb-2 flex items-center gap-2 text-[13px] text-ink"><span>{tx('Rules')}</span>
        <select name="advop" defaultValue={sp.advop ?? 'and'} className="input !w-auto !py-0.5"><option value="and">{tx('All (AND)')}</option><option value="or">{tx('Any (OR)')}</option></select></div>
      {rows.map((r, i) => (
        <div key={i} className="mb-1 grid grid-cols-[1fr_110px_1fr] gap-1">
          <select name={`r_c${i}`} defaultValue={r.c} className="input !py-0.5"><option value="">—</option>{def.columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
          <select name={`r_o${i}`} defaultValue={r.o} className="input !py-0.5">{OPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input name={`r_v${i}`} defaultValue={r.v} className="input !py-0.5" />
        </div>
      ))}
      <button className="btn-gold mt-1 !py-1">{tx('Find')}</button>
    </form>
  );
}
