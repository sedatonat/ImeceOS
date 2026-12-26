import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { vendorPairs } from '@/lib/vendors';
import { fetchAll } from '@/lib/fetch-all';
import { requestMerge, decideMerge } from '../actions';
import { tx } from '@/lib/tx';

/** Duplicate vendor detection: same tax no., similar name (Cyrillic–Latin and company-type suffix removed). Merge is request → approval; the old identity redirects to the new one. */
export default async function Mukerrer() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['vendor_merges']);
  const [{ data: L }, { data: req }] = await Promise.all([fetchAll<{ id: string; name: string; tax_no: string | null }>(() => supabase.from('vendors').select('id, name, tax_no').not('status', 'in', '(merged,candidate)')), supabase.from('vendor_merges').select('*, f:from_id(name), t:to_id(name)').order('requested_at', { ascending: false })]);
  L.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const pairs = vendorPairs(L).map((p) => ({ ...p, why: p.tax ? tx('Same tax no.') : p.s === 1 ? tx('Same name (suffix/alphabet difference)') : tx('Similar name · {a}%', { a: Math.round(p.s * 100) }) }));
  return (
    <div>
      <PageHead title={tx('Duplicate vendor check')} kicker={tx('Tax no. · name similarity · Cyrillic–Latin · merge request and approval (separation of duties)')}><Link href="/app/vendors" className="btn-ghost">{tx('List')}</Link></PageHead>
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-2">
        <section className="card p-3"><p className="mb-2 font-semibold">{tx('Possible duplicate pairs · {length}', { length: pairs.length })}</p>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Record A')}</th><th>{tx('Record B')}</th><th>{tx('Why')}</th><th>{tx('Merge (A → B)')}</th></tr></thead>
            <tbody>{pairs.slice(0, 100).map((p, i) => <tr key={i}><td><Link href={`/app/vendors/${p.a.id}`} className="text-gold">{p.a.name}</Link><p className="font-mono text-[11px] text-muted">{p.a.tax_no}</p></td><td><Link href={`/app/vendors/${p.b.id}`} className="text-gold">{p.b.name}</Link><p className="font-mono text-[11px] text-muted">{p.b.tax_no}</p></td><td className="text-[12px]">{p.why}</td>
              <td><May write={may('vendor_merges')} hide><form action={requestMerge} className="flex gap-1"><input type="hidden" name="from_id" value={p.a.id} /><input type="hidden" name="to_id" value={p.b.id} /><input type="hidden" name="reason" value={p.why} /><button className="text-[12px] text-gold">A → B</button></form></May><May write={may('vendor_merges')} hide><form action={requestMerge}><input type="hidden" name="from_id" value={p.b.id} /><input type="hidden" name="to_id" value={p.a.id} /><input type="hidden" name="reason" value={p.why} /><button className="text-[12px] text-gold">B → A</button></form></May></td></tr>)}</tbody></table></div>
          {!pairs.length && <p className="p-2 text-sm text-ok">{tx('No possible duplicates found.')}</p>}
          <May write={may('vendor_merges')} hide><form action={requestMerge} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-4"><p className="text-[12px] text-muted sm:col-span-4">{tx('Manual merge request')}</p>
            <input name="from" list="all-vendors" required placeholder={tx('Old record: name or tax no.')} className="input" autoComplete="off" />
            <input name="to" list="all-vendors" required placeholder={tx('Record to keep: name or tax no.')} className="input" autoComplete="off" />
            <input name="reason" placeholder={tx('Justification')} className="input" /><button className="btn-gold">{tx('Submit request')}</button>
            <datalist id="all-vendors">{L.map((v) => <option key={v.id} value={v.name}>{v.tax_no ?? ''}</option>)}</datalist></form></May>
        </section>
        <section className="card p-3"><p className="mb-2 font-semibold">{tx('Merge requests')}</p>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Old → kept')}</th><th>{tx('Justification')}</th><th>{tx('Status')}</th><th></th></tr></thead>
            <tbody>{(req ?? []).map((r: any) => <tr key={r.id}><td className="text-[12px]">{r.f?.name} → <b>{r.t?.name}</b></td><td className="text-[12px]">{r.reason}</td><td className="text-[12px]">{({ requested: tx('awaiting approval'), done: tx('merged'), rejected: tx('rejected') } as any)[r.status]}<p className="text-[10px] text-muted">{fmtDateTime(r.decided_at ?? r.requested_at)}{r.moved ? tx(' · {a} records moved', { a: Object.values(r.moved as Record<string, number>).reduce((a, b) => a + b, 0) }) : ''}</p></td>
              <td>{r.status === 'requested' && <div className="flex gap-2">{['done', 'rejected'].map((t) => <May key={t} write={may('vendor_merges')}><form key={t} action={decideMerge}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={t} /><button className={`text-[12px] ${t === 'done' ? 'text-ok' : 'text-danger'}`}>{t === 'done' ? tx('Approve and merge') : tx('Reject')}</button></form></May>)}</div>}</td></tr>)}</tbody></table></div>
          {!req?.length && <p className="p-2 text-[12px] text-muted">{tx('No requests.')}</p>}
        </section>
      </div>
    </div>
  );
}
