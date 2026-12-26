import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { PageHead } from '@/components/Shell';
import { requireActive, displayName } from '@/lib/session';
import { fmtDateTime, fmtNum } from '@/lib/format';
import { rateVendor } from '../actions';
import { tx } from '@/lib/tx';

export default async function Puan() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['vendor_ratings']);
  const [{ data: vendors }, { data: rates }, { data: people }] = await Promise.all([
    supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name'), supabase.from('vendor_ratings').select('*').order('created_at', { ascending: false }), supabase.from('profiles').select('id, first_name, last_name, email'),
  ]);
  const avg = (id: string) => { const r = (rates ?? []).filter((x) => x.vendor_id === id); return r.length ? r.reduce((a, b) => a + b.score, 0) / r.length : null; };
  const who = (id: string) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  return (
    <div>
      <PageHead title={tx('Vendor rating')} kicker={tx('1–10 · each review is stored with person and date')} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card p-2 lg:col-span-2">
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Vendor')}</th><th className="text-end">{tx('Average')}</th><th>{tx('Latest comment')}</th></tr></thead>
            <tbody>{(vendors ?? []).map((v) => { const a = avg(v.id); const last = (rates ?? []).find((r) => r.vendor_id === v.id); return <tr key={v.id}><td>{v.name}</td><td className={`text-end ${a == null ? 'text-muted' : a >= 7 ? 'text-ok' : a >= 5 ? 'text-warn' : 'text-danger'}`}>{a == null ? '—' : fmtNum(a, 1)}</td><td className="text-[12px]">{last ? `${last.comment ?? ''} — ${who(last.user_id)}, ${fmtDateTime(last.created_at)}` : '—'}</td></tr>; })}</tbody></table></div>
        </section>
        <section className="card h-fit p-4"><p className="kicker">{tx('Rate vendor')}</p>
          <May write={may('vendor_ratings')}><form action={rateVendor} className="mt-3 grid gap-2"><select name="vendor_id" className="input">{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <input type="number" name="score" min={1} max={10} required placeholder={tx('Score 1–10')} className="input" /><textarea name="comment" placeholder={tx('Quality, delivery time, communication…')} className="input" /><button className="btn-gold">{tx('Save')}</button></form></May></section>
      </div>
    </div>
  );
}
