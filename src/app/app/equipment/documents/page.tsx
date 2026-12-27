import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { DOC_STATE, DOC_TYPE, STATUS, pill } from '@/lib/equipment';
import { Empty, Field, Head, NotInstalled, Pill, lookups } from '../ui';
import { addDocument } from '../actions';
import { todayIst } from '@/lib/day';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * Equipment document control: equipment × mandatory document matrix. A missing or expired mandatory document locks the equipment (cannot be dispatched).
 * Formal distribution (submission to client / engineer, transmittal, revision) happens in DCC; the document is linked to the DCC record.
 */
export default async function Documents(props: { searchParams: Promise<{ all?: string; f?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['@equipment']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [as, ds, cp, od] = await Promise.all([
    supabase.from('eq_assets').select('id, code, name, class_code, status, project_id').neq('status', 'DISPOSED').order('code'),
    supabase.from('eq_doc_status').select('*'),
    supabase.from('eq_asset_compliance').select('*'),
    supabase.from('eq_operators').select('id, name, cert_no, cert_expires, is_active').eq('is_active', true),
  ]);
  const comp = Object.fromEntries((cp.data ?? []).map((c: any) => [c.asset_id, c]));
  const D: Record<string, Record<string, any>> = {};
  for (const d of ds.data ?? []) (D[d.asset_id] ??= {})[d.doc_type] = d;
  const types = Array.from(new Set(L.classes.flatMap((c: any) => c.required_docs ?? []))) as string[];
  const f = sp.f ?? 'all';
  const assets = (as.data ?? []).filter((a: any) => (L.cls[a.class_code]?.required_docs ?? []).length || D[a.id])
    .filter((a: any) => f === 'all' || (f === 'locked' && comp[a.id]?.locked) || (f === 'expiring' && comp[a.id]?.expiring) || (f === 'onsite' && comp[a.id]?.locked && a.status === 'ASSIGNED'));
  const t = todayIst();
  const opsBad = (od.data ?? []).filter((o: any) => o.cert_expires && o.cert_expires < t);
  return (
    <div className="min-w-0">
      <Head kicker={tx('document control')} title={tx('Documents and compliance')} sub={tx('Mandatory documents are defined on the equipment class (Settings). A red cell locks the equipment. If the client wants certificates before mobilisation, the document is sent from DCC by transmittal.')}>
        <a href="/api/equipment/export?kind=docs" className="btn-ghost">CSV</a>
        <Link href="/app/dcc/documents/upload" className="btn-ghost">{tx('Upload to DCC')}</Link>
      </Head>
      <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-1.5">{[['all', tx('All')], ['locked', `${tx('Locked')} · ${(cp.data ?? []).filter((c: any) => c.locked).length}`], ['onsite', tx('Locked and on site')], ['expiring', tx('Expiring (warning window)')]].map(([k, l]) => <Link key={k} href={`?f=${k}`} className={f === k ? 'btn-gold !py-1.5' : 'btn-ghost !py-1.5'}>{l}</Link>)}</div>
          {assets.length ? <div className="card overflow-x-auto">
            <table className="w-full min-w-[980px] text-[11px]">
              <thead className="bg-surface-2 text-start text-muted"><tr><th className="px-3 py-2 font-medium">{tx('Equipment')}</th><th className="px-3 py-2 font-medium">{tx('Status')}</th>{types.map((t) => <th key={t} className="px-2 py-2 font-medium">{DOC_TYPE[t]}</th>)}<th className="px-3 py-2 font-medium">{tx('Result')}</th></tr></thead>
              <tbody>{firstRows(assets, sp).map((a: any) => {
                const req: string[] = L.cls[a.class_code]?.required_docs ?? [];
                return (
                  <tr key={a.id} className="border-t border-border/70">
                    <td className="px-3 py-1.5"><Link className="font-mono text-gold" href={`/app/equipment/assets/${a.code}?tab=docs`}>{a.code}</Link> <span className="text-muted">{a.name}</span></td>
                    <td className="px-3 py-1.5"><Pill p={pill(STATUS as any, a.status) as any} /></td>
                    {types.map((t) => { const d = D[a.id]?.[t]; if (!req.includes(t) && !d) return <td key={t} className="px-2 py-1.5 text-muted">·</td>;
                      const s = d?.state ?? 'MISSING'; return <td key={t} className="px-2 py-1.5"><span className={`pill ${DOC_STATE[s].c}`}>{s === 'MISSING' ? tx('none on file') : d.expires_on ? fmtDay(d.expires_on) : tx('no expiry')}</span></td>; })}
                    <td className="px-3 py-1.5">{comp[a.id]?.locked ? <span className="pill border-danger/60 text-danger">{tx('Locked')}{comp[a.id]?.last_insp_fail ? ` · ${tx('FAILED')}` : ''}</span> : <span className="pill border-ok/50 text-ok">{tx('OK')}</span>}</td>
                  </tr>);
              })}</tbody>
            </table><MoreRows of={assets.length} /></div> : <Empty t={tx('No equipment matches the filter.')} />}
          <section className="card p-4">
            <p className="font-semibold">{tx('Operator certificates')}</p>
            <p className="mt-1 text-[13px]">{opsBad.length ? <span className="text-danger">{tx('Expired certificates for {n} operators: {names}. Usage entered with these operators raises a warning.', { n: opsBad.length, names: opsBad.map((o: any) => o.name).join(', ') })}</span> : <span className="text-ok">{tx('All active operators have valid certificates.')}</span>} <Link href="/app/equipment/operators" className="text-gold">{tx('Operators')} →</Link></p>
          </section>
        </section>
        <May write={may('@equipment')} hide><form action={addDocument} className="card h-fit space-y-2 p-4">
          <input type="hidden" name="back" value="/app/equipment/documents" />
          <p className="font-semibold">{tx('Attach document')}</p>
          <Field l={tx('Equipment')}><select name="asset_id" required className="input">{(as.data ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.code} · {a.name}{comp[a.id]?.locked ? ` · ${tx('LOCKED')}` : ''}</option>)}</select></Field>
          <Field l={tx('Type')}><select name="doc_type" className="input">{Object.entries(DOC_TYPE).filter(([k]) => k !== 'OPERATOR_CERT').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l={tx('No.')}><input name="number" className="input" /></Field><Field l={tx('Issuer')}><input name="issuer" className="input" /></Field>
            <Field l={tx('Date of issue')}><DateField name="issued_on" className="input" /></Field><Field l={tx('Expiry')}><DateField name="expires_on" className="input" /></Field></div>
          <Field l={tx('File')}><input type="file" name="file" accept=".pdf,image/*" className="input" /></Field>
          <button className="btn-gold w-full">{tx('Save')}</button>
        </form></May>
      </div>
    </div>
  );
}
