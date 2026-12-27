import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Bar, Empty, FilterChips, Pill, StatusPill, StatusTabs } from '@/components/ui';
import { Avatar } from '../tasks/ui';
import { requireActive } from '@/lib/session';
import { fmtNum, fmtDate, pctText } from '@/lib/format';
import { VTYPE, VSTATUS } from '@/lib/vendors';
import { rateFn } from '@/lib/cost';
import { syncDirectory } from './actions';
import { tx } from '@/lib/tx';
import { scorecard, pickWeights } from '@/lib/vendorscore';
import { BAND_TONE, bandLabel } from './[id]/Performance';
import { findWords } from '@/lib/find-words';

export const maxDuration = 60;
const PAGE = 100;

/** Vendor and subcontractor list: type (4), status (5), order volume, RFQ invitations/quotes/wins, score. */
export default async function Vendors(props: { searchParams: Promise<{ q?: string; t?: string; s?: string; c?: string; p?: string; sync?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const rate = await rateFn(supabase);
  const page = Math.max(1, Number(searchParams.p) || 1);
  let q: any = supabase.from('vendors').select('*', { count: 'exact' }).order('status').order('name').range((page - 1) * PAGE, page * PAGE - 1);
  if (searchParams.t) q = q.eq('vendor_type', searchParams.t);
  q = searchParams.s ? q.eq('status', searchParams.s) : q.neq('status', 'merged');
  q = findWords(q, searchParams.q, ['name', 'tax_no', 'brands', 'materials', 'contact_name', 'email', 'phone']);
  if (searchParams.c === 'none') q = q.eq('category_codes', '{}').in('status', ['active', 'approved', 'candidate']); // vendors that can never be suggested (0096)
  else if (searchParams.c) q = q.contains('category_codes', [searchParams.c.toUpperCase()]);
  const [{ data: vs, count }, { count: mergeReq }] = await Promise.all([
    q, supabase.from('vendor_merges').select('id', { count: 'exact', head: true }).eq('status', 'requested'),
  ]);
  const vids = (vs ?? []).map((v: any) => v.id);
  // Figures only for the vendors on this page.
  const [{ data: perf }, { data: vpr }, { data: ws }, { data: pos }, { data: rv }, { data: rt }, { data: aw }]: { data: any[] | null }[] = vids.length ? await Promise.all([
    supabase.from('v_vendor_perf').select('*').in('vendor_id', vids), supabase.from('vendor_period_ratings').select('vendor_id, criterion, score').in('vendor_id', vids), supabase.from('vendor_score_weights').select('*'),
    supabase.from('v_po').select('vendor_id, gross_total, currency, status, created_at').in('vendor_id', vids).in('status', ['approved', 'closed']), supabase.from('rfq_vendors_r').select('vendor_id, status, quote_total').in('vendor_id', vids),
    supabase.from('vendor_ratings').select('vendor_id, score').in('vendor_id', vids), supabase.from('po').select('vendor_id').in('vendor_id', vids).not('rfq_id', 'is', null),
  ]) : Array.from({ length: 7 }, () => ({ data: [] }));
  const card = (v: any) => { const p = (perf ?? []).find((x: any) => x.vendor_id === v.id); return { p, ...scorecard(p, (vpr ?? []).filter((x: any) => x.vendor_id === v.id), pickWeights(ws, v.category_codes ?? [])) }; };
  const stat = (id: string) => {
    const p = (pos ?? []).filter((x) => x.vendor_id === id && ['approved', 'closed'].includes(x.status));
    const r = (rv ?? []).filter((x) => x.vendor_id === id);
    const sc = (rt ?? []).filter((x) => x.vendor_id === id);
    return { po: p.length, amt: p.reduce((a, x) => a + Number(x.gross_total) * rate(x.currency), 0), last: p.map((x) => x.created_at).sort().pop(), inv: r.length, quoted: r.filter((x) => x.quote_total !== null || x.status === 'quoted').length, won: (aw ?? []).filter((x) => x.vendor_id === id).length, score: sc.length ? sc.reduce((a, x) => a + Number(x.score), 0) / sc.length : null };
  };
  const total = count ?? 0;
  const link = (n: number) => { const u = new URLSearchParams(); Object.entries({ ...searchParams, sync: undefined, p: n > 1 ? String(n) : undefined }).forEach(([a, b]) => b && u.set(a, b)); return '?' + u.toString(); };
  const sync = searchParams.sync?.split('.').map(Number);
  return (
    <div>
      <PageHead title={tx('Vendor and subcontractor card')} kicker={tx('Type · status and reason · duplicate check · RFQ invitations/quotes/wins · order volume')}>
        <Link href="/app/vendors/duplicates" className="btn-ghost">{tx('Duplicate check{a}', { a: mergeReq ? tx(' · {mergeReq} requests', { mergeReq }) : '' })}</Link>
        <form action={syncDirectory}><button className="btn-ghost">{tx('Sync from TradeArtery')}</button></form>
        <Link href="/app/vendors/new" className="btn-gold">{tx('+ New vendor')}</Link>
      </PageHead>
      <div className="space-y-3 p-4 sm:p-6">
        {sync && <p className="card px-4 py-2 text-sm">{tx('Sync finished: {a} new, {b} updated{c}{d}.', { a: sync[0], b: sync[1], c: sync[2] ? tx(', {a} could not be read', { a: sync[2] }) : '', d: sync[3] ? tx(', {a} queued (sync again)', { a: sync[3] }) : '' })}</p>}
        <StatusTabs cur={searchParams.t ?? ''} href={(k) => { const u = new URLSearchParams(); Object.entries({ ...searchParams, t: k || undefined }).forEach(([a, b]) => b && u.set(a, b)); return '?' + u.toString(); }}
          tabs={[{ k: '', l: tx('All'), n: searchParams.t ? undefined : total }, ...VTYPE.map(([k, l]) => ({ k, l: String(l), n: searchParams.t === k ? total : undefined }))]} />
        <form className="flex flex-wrap items-center gap-2">
          {searchParams.t && <input type="hidden" name="t" value={searchParams.t} />}
          <span className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm"><Search size={15} className="text-muted" /><input name="q" defaultValue={searchParams.q} placeholder={tx('Legal name, contact, e-mail, brand, material')} className="w-full bg-transparent py-2 text-sm outline-none" /></span>
          <select name="s" defaultValue={searchParams.s ?? ''} className="input !w-44"><option value="">{tx('Unmerged')}</option>{VSTATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input name="c" defaultValue={searchParams.c} placeholder={tx('Category code')} className="input !w-36" />
          <button className="btn-ghost !py-2">{tx('Apply')}</button>
          <span className="ms-auto text-[12px] text-muted">{tx('{total} companies', { total })}</span>
        </form>
        {searchParams.c === 'none' && <FilterChips chips={[{ label: tx('No category code'), href: link(1).replace(/([?&])c=none&?/, '$1') || '?' }]} />}
        <div className="card overflow-hidden">
          <div className="max-h-[calc(100vh-300px)] overflow-auto">
          <table className="tbl tbl-sticky min-w-full"><thead><tr><th>{tx('Company')}</th><th>{tx('Categories')}</th><th>{tx('RFQ success')}</th><th className="text-end">PO</th><th className="text-end">{tx('PO amount (TRY)')}</th><th>{tx('Last PO')}</th><th className="text-end">OTIF</th><th className="text-end">PPM</th><th>{tx('Scorecard')}</th><th className="text-end">{tx('Rating')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{(vs ?? []).map((v: any) => { const s = stat(v.id); const c = card(v); const st = VSTATUS.find((x) => x[0] === v.status); const win = s.quoted ? Math.round((s.won / s.quoted) * 100) : null; return (
              <tr key={v.id}>
                <td><Link href={`/app/vendors/${v.id}`} className="flex items-center gap-2.5"><Avatar name={v.name} /><span className="min-w-0"><span className="block max-w-[280px] truncate font-medium text-ink hover:text-gold">{v.name}</span><span className="block text-[11px] text-muted">{VTYPE.find((x) => x[0] === v.vendor_type)?.[1] ?? v.vendor_type}{[v.city, v.country].filter(Boolean).length ? ` · ${[v.city, v.country].filter(Boolean).join(', ')}` : ''}{v.tax_no ? ` · ${tx('Tax ID')} ${v.tax_no}` : ''}</span></span></Link></td>
                <td><span className="flex max-w-[200px] flex-wrap gap-1">{(v.category_codes ?? []).slice(0, 4).map((c: string) => <span key={c} className="chip code">{c}</span>)}{(v.category_codes ?? []).length > 4 && <span className="chip">+{(v.category_codes ?? []).length - 4}</span>}</span></td>
                <td className="min-w-[150px]">{s.inv ? <span className="flex items-center gap-2"><span className="w-16"><Bar value={win ?? 0} tone={win !== null && win >= 30 ? 'ok' : 'gold'} /></span><span className="text-[11px] text-muted tabular-nums">{tx('{won}/{quoted} · {inv} invitations', { won: s.won, quoted: s.quoted, inv: s.inv })}</span></span> : <span className="text-[12px] text-muted/60">{tx('no invitations')}</span>}</td>
                <td className="num">{s.po || '—'}</td><td className="num code">{s.amt ? fmtNum(s.amt, 0) : '—'}</td><td className="text-[12px] text-muted">{s.last ? fmtDate(s.last) : '—'}</td>
                <td className="num">{c.p?.otif_pct === null || c.p?.otif_pct === undefined ? <span className="text-muted/60">—</span> : pctText(fmtNum(Number(c.p.otif_pct), 0))}</td>
                <td className="num">{c.p?.ppm === null || c.p?.ppm === undefined ? <span className="text-muted/60">—</span> : fmtNum(Number(c.p.ppm), 0)}</td>
                <td>{c.band ? <Pill tone={BAND_TONE[c.band]} title={c.used.join(', ')}>{bandLabel(c.band)} · {fmtNum(c.score!, 0)}</Pill> : <span className="text-[12px] text-muted/60">—</span>}</td>
                <td className="num">{s.score === null ? <span className="text-muted/60">—</span> : <Pill tone={s.score >= 4 ? 'ok' : s.score >= 3 ? 'gold' : 'warn'} dot={false}>{fmtNum(s.score, 1)}</Pill>}</td>
                <td title={v.status_reason ?? ''}><StatusPill s={v.status} label={st?.[1]} /></td></tr>); })}</tbody></table>
          {!vs?.length && <Empty title={tx('No companies found')} text={tx('Change the filters or add a new vendor.')} action={<Link href="/app/vendors/new" className="btn-gold">{tx('+ New vendor')}</Link>} />}
          </div>
          {total > PAGE && <nav aria-label={tx('Pages')} className="flex items-center justify-end gap-3 border-t border-border px-4 py-2 text-[12px]">
            {page > 1 && <Link href={link(page - 1)} className="text-gold">{tx('← Previous')}</Link>}
            <span className="text-muted tabular-nums">{page} / {Math.ceil(total / PAGE)}</span>
            {page * PAGE < total && <Link href={link(page + 1)} className="text-gold">{tx('Next →')}</Link>}
          </nav>}
        </div>
      </div>
    </div>
  );
}
