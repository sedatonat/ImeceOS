import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, Pill, Section, StatusPill, StatusTabs, MoreFields, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { riskLevel } from '@/lib/vendorscore';
import { RISK_CATEGORIES, RISK_RESPONSES } from '@/lib/supply-risk';
import { saveSupplyRisk } from './actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

const TONE = { high: 'danger', medium: 'warn', low: 'ok' } as const;
const LVL = (s: number) => ({ high: tx('High'), medium: tx('Medium'), low: tx('Low') })[riskLevel(s)];
const CELL = { high: 'bg-danger/25', medium: 'bg-warn/25', low: 'bg-ok/20' } as const;

/** Supply risk register: list, 5×5 heat map and form. Opened from the single-source alert with the package filled in. */
export default async function SupplyRisks(props: { searchParams: Promise<{ all?: string; durum?: string; kat?: string; q?: string; id?: string; new?: string; schedule?: string; category?: string; p?: string; i?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: rows }, { data: can }, { data: projects }, { data: vendors }, { data: pos }, { data: pkgs }, { data: people }] = await Promise.all([
    supabase.from('supply_risks').select('*, projects(job_no), vendors(name), po(number), proc_schedule(package_code, title)').order('score', { ascending: false }).limit(1000),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.supply_risks.change' }),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('vendors').select('id, name').eq('status', 'active').order('name').limit(2000),
    supabase.from('po').select('id, number').order('created_at', { ascending: false }).limit(500),
    supabase.from('proc_schedule').select('id, project_id, package_code, title').order('package_code').limit(1000),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name'),
  ]);
  const today = todayIst();
  const all = (rows ?? []) as any[];
  const durum = searchParams.durum ?? 'open';
  const q = (searchParams.q ?? '').toLowerCase();
  const overdue = (r: any) => r.status === 'open' && r.review_due && r.review_due < today;
  const shown = all.filter((r) => (durum === 'all' || (durum === 'overdue' ? overdue(r) : r.status === durum)) && (!searchParams.kat || r.category === searchParams.kat)
    && (!searchParams.p || String(r.probability) === searchParams.p) && (!searchParams.i || String(r.impact) === searchParams.i)
    && (!q || [r.title, r.item, r.action, r.vendors?.name, r.projects?.job_no, r.proc_schedule?.package_code, r.po?.number].some((x) => String(x ?? '').toLowerCase().includes(q))));
  const sel = all.find((r) => r.id === searchParams.id);
  const pre = searchParams.new && searchParams.schedule ? (pkgs ?? []).find((p) => p.id === searchParams.schedule) : null;
  const f: any = sel ?? (pre ? { schedule_id: pre.id, project_id: pre.project_id, title: tx('Single source: {c} {t}', { c: pre.package_code, t: pre.title }), category: searchParams.category ?? 'single_source' } : {});
  const qs = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); const m = { durum: searchParams.durum, kat: searchParams.kat, q: searchParams.q, p: searchParams.p, i: searchParams.i, ...o }; Object.entries(m).forEach(([k, v]) => v && u.set(k, v)); return `?${u}`; };
  const open = all.filter((r) => r.status === 'open');
  const cnt = (p: number, i: number) => open.filter((r) => r.probability === p && r.impact === i).length;
  const nm = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email : '—'; };
  const CAT = Object.fromEntries(RISK_CATEGORIES); const RESP = Object.fromEntries(RISK_RESPONSES.map(([k, l]) => [k, l]));
  const opts = [1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>);
  return (
    <div>
      <PageHead title={tx('Supply risk register')} kicker={tx('Probability × impact (5×5) · response · owner · review date')}>
        {can && !sel && !searchParams.new && <Link href={qs({ new: '1' })} className="btn-gold">{tx('New supply risk')}</Link>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {can && (sel || searchParams.new) && (
          <Section title={sel ? tx('Edit risk') : tx('New supply risk')} action={<Link href={qs({})} className="text-[12px] text-muted hover:text-ink">{tx('Close')}</Link>}>
            <form action={saveSupplyRisk} key={sel?.id ?? (pre?.id ?? 'new')} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:items-end">
              {sel && <input type="hidden" name="id" value={sel.id} />}
              <Field label={tx('Title')} required wide><input name="title" required defaultValue={f.title ?? ''} className="input" /></Field>
              <Field label={tx('Category')}><Select name="category" defaultValue={f.category ?? 'other'} className="input">{RISK_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label={tx('Project')}><Select name="project_id" defaultValue={f.project_id ?? ''} className="input"><option value="">—</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></Field>
              <Field label={tx('Probability (1–5)')} required><select name="probability" defaultValue={f.probability ?? 3} className="input">{opts}</select></Field>
              <Field label={tx('Impact (1–5)')} required><select name="impact" defaultValue={f.impact ?? 3} className="input">{opts}</select></Field>
              <Field label={tx('Response')}><select name="response" defaultValue={f.response ?? 'treat'} className="input">{RISK_RESPONSES.map(([k, l, d]) => <option key={k} value={k} title={d}>{l}</option>)}</select></Field>
              <Field label={tx('Owner')}><Select name="owner" defaultValue={f.owner ?? ''} className="input"><option value="">—</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{[p.first_name, p.last_name].filter(Boolean).join(' ') || p.email}</option>)}</Select></Field>
              <Field label={tx('Review due')}><DateField name="review_due" defaultValue={f.review_due ?? ''} /></Field>
              <Field label={tx('Action')} wide><input name="action" defaultValue={f.action ?? ''} className="input" /></Field>
              <Field label={tx('Status')}><Select name="status" defaultValue={f.status ?? 'open'} className="input"><option value="open">{tx('Open')}</option><option value="closed">{tx('Closed')}</option></Select></Field>
              <MoreFields what={[tx('Package'), tx('Order (PO)'), tx('Vendor'), tx('Item'), tx('Residual probability'), tx('Residual impact')].join(', ')}>
                <Field label={tx('Package')}><Select name="schedule_id" defaultValue={f.schedule_id ?? ''} className="input"><option value="">—</option>{(pkgs ?? []).map((p) => <option key={p.id} value={p.id}>{p.package_code} · {p.title}</option>)}</Select></Field>
                <Field label={tx('Order (PO)')}><Select name="po_id" defaultValue={f.po_id ?? ''} className="input"><option value="">—</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number}</option>)}</Select></Field>
                <Field label={tx('Vendor')}><Select name="vendor_id" defaultValue={f.vendor_id ?? ''} className="input"><option value="">—</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
                <Field label={tx('Item')}><input name="item" defaultValue={f.item ?? ''} className="input" /></Field>
                <Field label={tx('Residual probability')}><select name="residual_probability" defaultValue={f.residual_probability ?? ''} className="input"><option value="">—</option>{opts}</select></Field>
                <Field label={tx('Residual impact')}><select name="residual_impact" defaultValue={f.residual_impact ?? ''} className="input"><option value="">—</option>{opts}</select></Field>
              </MoreFields>
              <button className="btn-gold">{tx('Save')}</button>
            </form>
          </Section>
        )}
        <StatusTabs cur={durum} href={(k) => qs({ durum: k })} tabs={[{ k: 'open', l: tx('Open'), n: open.length }, { k: 'overdue', l: tx('Review overdue'), n: all.filter(overdue).length, tone: 'danger' }, { k: 'closed', l: tx('Closed'), n: all.filter((r) => r.status === 'closed').length }, { k: 'all', l: tx('Everything'), n: all.length }]} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-3">
            <form className="flex flex-wrap items-center gap-2">
              {searchParams.durum && <input type="hidden" name="durum" value={searchParams.durum} />}
              <input name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('Search: title, item, vendor, package, PO')} className="input !w-72" />
              <select name="kat" defaultValue={searchParams.kat ?? ''} className="input !w-56"><option value="">{tx('All categories')}</option>{RISK_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <button className="btn-ghost">{tx('Show')}</button>
            </form>
            <FilterChips chips={[...(searchParams.kat ? [{ label: CAT[searchParams.kat], href: qs({ kat: undefined }) }] : []), ...(searchParams.p && searchParams.i ? [{ label: tx('P{p} × I{i}', { p: searchParams.p, i: searchParams.i }), href: qs({ p: undefined, i: undefined }) }] : []), ...(searchParams.q ? [{ label: `“${searchParams.q}”`, href: qs({ q: undefined }) }] : [])]} clear={qs({ kat: undefined, q: undefined, p: undefined, i: undefined })} />
            <div className="card overflow-x-auto">
              <table className="tbl min-w-full">
                <thead><tr><th>{tx('Risk')}</th><th>{tx('Linked to')}</th><th className="num">{tx('Score')}</th><th>{tx('Response')}</th><th>{tx('Owner')}</th><th>{tx('Review')}</th>{durum === 'all' && <th>{tx('Status')}</th>}</tr></thead>
                <tbody>{firstRows(shown, searchParams).map((r) => (
                  <tr key={r.id}>
                    <td className="min-w-[220px]"><Link href={qs({ id: r.id })} className="text-gold hover:underline">{r.title}</Link><span className="block text-[11px] text-muted">{CAT[r.category]}{r.item ? ` · ${r.item}` : ''}</span></td>
                    <td className="text-[12px]">{(r.po_id ? [r.vendors?.name] : [r.projects?.job_no, r.proc_schedule?.package_code, r.vendors?.name]).filter(Boolean).join(' · ') || (r.po_id ? '' : '—')}{r.po_id && <Link href={`/app/orders/${r.po_id}`} className="block code text-gold">{r.po?.number}</Link>}</td>
                    <td className="num"><Pill tone={TONE[riskLevel(r.score)]}>{r.score} · {LVL(r.score)}</Pill><span className="block text-[11px] text-muted">P{r.probability} × I{r.impact}{r.residual_probability && r.residual_impact ? ` → ${r.residual_probability * r.residual_impact}` : ''}</span></td>
                    <td className="text-[12px]">{RESP[r.response]}</td>
                    <td className="text-[12px]">{nm(r.owner)}</td>
                    <td className={overdue(r) ? 'font-semibold text-danger' : ''}>{fmtDay(r.review_due)}</td>
                    {durum === 'all' && <td><StatusPill s={r.status === 'open' ? 'open' : 'closed'} label={r.status === 'open' ? tx('Open') : tx('Closed')} /></td>}
                  </tr>))}</tbody>
              </table><MoreRows of={shown.length} />
              {!shown.length && <Empty title={tx('No supply risks')} />}
            </div>
          </div>
          <section className="card h-fit p-4">
            <p className="font-semibold">{tx('Heat map (open risks)')}</p>
            <div className="mt-2 grid grid-cols-[20px_repeat(5,1fr)] gap-1 text-center text-[12px]">
              {[5, 4, 3, 2, 1].map((p) => [<span key={`l${p}`} className="self-center text-[10px] text-muted">{p}</span>, ...[1, 2, 3, 4, 5].map((i) => { const n = cnt(p, i); return <Link key={`${p}${i}`} href={qs({ p: String(p), i: String(i), durum: 'open' })} title={tx('Probability {p} × impact {i}', { p, i })} className={`flex aspect-square items-center justify-center rounded ${CELL[riskLevel(p * i)]} ${n ? 'font-semibold text-ink' : 'text-muted/50'}`}>{n || '·'}</Link>; })])}
              <span />{[1, 2, 3, 4, 5].map((i) => <span key={`b${i}`} className="text-[10px] text-muted">{i}</span>)}
            </div>
            <p className="mt-2 text-[11px] text-muted">{tx('Rows: probability · columns: impact. Click a cell to filter.')}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
