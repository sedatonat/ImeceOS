import { amountInput } from '@/lib/format';
import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { INSP_KIND, addDays, today } from '@/lib/equipment';
import { Field, Head, NotInstalled, lookups } from '../../ui';
import { addInspection } from '../../actions';

export const dynamic = 'force-dynamic';

/** Checklist for use on a phone: large touch targets, the class items, a note when not OK. */
export default async function NewInspection(props: { searchParams: Promise<{ asset?: string; kind?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase, profile } = await requireActive();
  const may = await canWrite(supabase, ['eq_inspections']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const { data: as } = await supabase.from('eq_assets').select('id, code, name, class_code, hour_meter').neq('status', 'DISPOSED').order('code');
  const a = (as ?? []).find((x: any) => x.id === sp.asset);
  const kind = sp.kind ?? 'DAILY';
  const c = a ? L.cls[a.class_code] : null;
  const items: string[] = kind === 'PERIODIC' ? [] : (c?.checklist ?? []).length ? c.checklist : [tx('General visual check'), tx('Leaks'), tx('Safety equipment')];
  const me = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || profile.email;
  return (
    <div className="min-w-0">
      <Head kicker={tx('inspection')} title={a ? `${a.code} · ${INSP_KIND[kind]}` : tx('Enter check')} />
      {!a ? (
        <form className="mx-auto max-w-md space-y-3 p-6">
          <Field l={tx('Equipment')}><select name="asset" className="input !py-3 text-base">{(as ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field>
          <Field l={tx('Check type')}><select name="kind" className="input !py-3 text-base">{Object.entries(INSP_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <button className="btn-gold w-full !py-3">{tx('Continue')}</button>
        </form>
      ) : (
        <May write={may('eq_inspections')} hide><form action={addInspection} className="mx-auto max-w-md space-y-3 p-6">
          <input type="hidden" name="asset_id" value={a.id} /><input type="hidden" name="kind" value={kind} /><input type="hidden" name="back" value={`/app/equipment/assets/${a.code}?tab=insp`} />
          <p className="text-[13px] text-muted">{a.name} · {c?.name}</p>
          <div className="grid grid-cols-2 gap-2"><Field l={tx('Date')}><DateField name="insp_date" defaultValue={today()} className="input" /></Field><Field l={tx('Meter')}><input name="meter" defaultValue={amountInput(a.hour_meter, 6)} inputMode="decimal" className="input" /></Field></div>
          <Field l={kind === 'PERIODIC' ? tx('Competent person') : tx('Inspector')}><input name="inspector" defaultValue={kind === 'PERIODIC' ? '' : me} className="input" /></Field>
          {kind === 'PERIODIC' ? (
            <>
              <Field l={tx('Organisation')}><select name="company" className="input">{L.vendors.filter((v: any) => v.vendor_type === 'service').map((v: any) => <option key={v.id}>{v.name}</option>)}</select></Field>
              <div className="grid grid-cols-2 gap-2"><Field l={tx('Report no.')}><input name="report_no" required className="input" /></Field><Field l={tx('Next check')}><DateField name="next_due" defaultValue={addDays(today(), 30 * (c?.periodic_months ?? 12))} className="input" /></Field></div>
              <Field l={tx('Result')}><select name="result" className="input"><option value="PASS">{tx('OK')}</option><option value="PASS_NOTES">{tx('Minor defects · OK')}</option><option value="FAIL">{tx('Major defect · do not use')}</option></select></Field>
              <p className="text-[11px] text-muted">{tx('The interval comes from the class settings ({n} months). Interval and scope must be verified against regulations and the equipment standard.', { n: c?.periodic_months ?? '—' })}</p>
            </>
          ) : (
            <div className="space-y-2">{items.map((it, i) => (
              <div key={i} className="card p-3">
                <input type="hidden" name="item" value={it} />
                <label className="flex items-center justify-between gap-3 text-[15px]"><span>{it}</span><input type="checkbox" name={`ok_${i}`} defaultChecked className="h-7 w-7 accent-[rgb(var(--c-gold))]" /></label>
                <input name={`note_${i}`} className="input mt-2 !py-1.5 text-[12px]" placeholder={tx('If not OK, what did you see?')} />
              </div>))}</div>
          )}
          <Field l={tx('Note')}><textarea name="note" rows={2} className="input" /></Field>
          <button className="btn-gold w-full !py-3 text-base">{tx('Save')}</button>
          {kind !== 'PERIODIC' && <p className="text-[11px] text-muted">{tx('Every item you untick counts as not OK. One item: passed with notes; two or more: failed (equipment locked, work order opened).')}</p>}
        </form></May>
      )}
    </div>
  );
}
