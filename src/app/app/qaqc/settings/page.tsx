import { tx, L, sys } from '@/lib/tx';
import { requireActive } from '@/lib/session';
import { Section } from '@/components/ui';
import Link from 'next/link';
import { KIND, PARTY, PUNCH_CAT, QC, WET_KINDS } from '@/lib/qaqc';
import { F, Head, NotInstalled } from '../ui';
import { addRootCause, saveSettings, saveWetSettings } from '../actions';
import { numberInput } from '@/lib/number';

export const dynamic = 'force-dynamic';

const CATS: [string, string][] = L([['DESIGN', 'Design'], ['WORKMANSHIP', 'Workmanship'], ['MATERIAL', 'Material'], ['METHOD', 'Method'], ['COORDINATION', 'Coordination'], ['EQUIPMENT', 'Equipment'], ['ENVIRONMENT', 'Environment / weather'], ['MANAGEMENT', 'Management']]);

/** QA/QC settings: consultant notice period, punch due days, calibration warning, re-inspection limit, root cause catalogue. */
export default async function Settings(props: { searchParams: Promise<{ ok?: string; err?: string; p?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const [{ data: st, error }, { data: rc }, { data: dept }, { data: pjs }] = await Promise.all([
    supabase.from('qc_settings').select('key, value'), supabase.from('qc_root_causes').select('*').order('sort'), supabase.rpc('qc_is_dept'),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
  ]);
  const pid = sp.p ?? pjs?.[0]?.id;
  const { data: ps } = await supabase.from('qc_project_settings').select('wet_sign_kinds').eq('project_id', pid ?? '').maybeSingle();
  const wet: string[] = ps?.wet_sign_kinds ?? [];
  if (error) return <NotInstalled />;
  const v = Object.fromEntries((st ?? []).map((r: any) => [r.key, r.value])) as Record<string, any>;
  return (
    <div className="min-w-0">
      <Head kicker={tx('settings')} title={tx('QA/QC settings')} sub={tx('These values are set according to the project quality plan (PQP) and the contract specification. Only the Quality team can change them.')} />
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-2">
        <Section title={tx('Periods and limits')}>
          <form action={saveSettings} className="space-y-4">
            <div><p className="label">{tx('Consultant notice period (hours)')}</p><div className="grid grid-cols-4 gap-2">{Object.entries(KIND).map(([k, x]) => <F key={k} l={x.short}><input name={`n_${k}`} defaultValue={numberInput(v.notice_hours?.[k])} inputMode="numeric" className="input" /></F>)}</div>
              <p className="mt-1 text-[11px] text-muted">{tx('Usually 24–48 hours in Gulf projects; a shorter request is marked as “short notice”.')}</p></div>
            <div><p className="label">{tx('Parties whose signature is required on requests without ITP (Quality always)')}</p>
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Type / kind')}</th>{['CONSULTANT', 'CLIENT', 'THIRD'].map((p) => <th key={p} className="text-center">{PARTY[p]}</th>)}</tr></thead>
                <tbody>{Object.entries(KIND).map(([k, x]) => <tr key={k}><td>{x.short}</td>{['CONSULTANT', 'CLIENT', 'THIRD'].map((p) => <td key={p} className="text-center"><input type="checkbox" name={`p_${k}_${p}`} defaultChecked={(v.default_parties?.[k] ?? []).includes(p)} className="h-4 w-4" /></td>)}</tr>)}</tbody></table></div>
              <p className="mt-1 text-[11px] text-muted">{tx('In requests linked to an ITP, parties come from the H / W codes of the activity. A user\'s party is determined from DCC company membership (consultant company → consultant).')}</p></div>
            <div><p className="label">{tx('Punch due period (days)')}</p><div className="grid grid-cols-3 gap-2">{Object.keys(PUNCH_CAT).map((c) => <F key={c} l={tx('Category {c}', { c })}><input name={`d_${c}`} defaultValue={numberInput(v.punch_due_days?.[c])} inputMode="numeric" className="input" /></F>)}</div></div>
            <div className="grid grid-cols-2 gap-2">
              <F l={tx('Calibration warning (days before)')}><input name="cal_warn_days" defaultValue={numberInput(v.cal_warn_days ?? 30)} inputMode="numeric" className="input" /></F>
              <F l={tx('Re-inspection limit')}><input name="reinspect_limit" defaultValue={numberInput(v.reinspect_limit ?? 3)} inputMode="numeric" className="input" /></F>
            </div>
            <p className="text-[11px] text-muted">{tx('When the same activity receives C this many times, opening an NCR becomes mandatory.')}</p>
            <button className="btn-gold" disabled={!dept}>{tx('Save')}</button>
          </form>
        </Section>
        <Section title={tx('Wet-signed form')} sub={tx('The digital signature is always valid. If the contract or employer requires a paper form, Quality makes it mandatory here per project; it can also be switched on or off per record.')}>
          <form className="mb-3 flex gap-2"><select name="p" defaultValue={pid} className="input">{(pjs ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><button className="btn-ghost">{tx('Pick')}</button></form>
          <form action={saveWetSettings} className="space-y-2"><input type="hidden" name="project_id" value={pid ?? ''} />
            {WET_KINDS.map(([k, l]) => <label key={k} className="flex items-center gap-2 text-[13px]"><input type="checkbox" name={`w_${k}`} defaultChecked={wet.includes(k)} className="h-4 w-4" />{l}</label>)}
            <p className="text-[11px] text-muted">{tx('For a mandatory type, when the result is A/B the record moves to “awaiting wet signature”; it closes when the scanned form (PDF / photo) is uploaded by Quality or the consultant / employer. A pending form blocks the handover certificate. On a certificate the acceptance signature cannot be applied before the minutes are uploaded. Changing the setting does not reopen old closed records.')}</p>
            <button className="btn-gold" disabled={!dept || !pid}>{tx('Save')}</button>
          </form>
        </Section>
        <Section title={tx('External users')} sub={tx('Invite consultant, employer, subcontractor, vendor and authority users one by one or in bulk.')}>
          <Link href={`${QC}/invites`} className="btn-ghost">{tx('Invitations →')}</Link>
        </Section>
        <Section title={tx('Root cause catalogue')} sub={tx('Shared by NCR, punch, CAR and lessons learned; to filter recurring problems by category')} pad={false}>
          <div className="overflow-x-auto"><table className="tbl"><tbody>{(rc ?? []).map((r: any) => <tr key={r.code} className={r.is_active ? '' : 'opacity-50'}><td className="code">{r.code}</td><td className="text-[12px] text-muted">{CATS.find(([k]) => k === r.category)?.[1]}</td><td>{sys(r.name)}</td></tr>)}</tbody></table></div>
          <form action={addRootCause} className="grid gap-2 border-t border-border/70 p-4 sm:grid-cols-[100px_150px_1fr_auto] sm:items-end">
            <F l={tx('Code')}><input name="code" required className="input" placeholder="WRK-04" /></F>
            <F l={tx('Category')}><select name="category" className="input">{CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
            <F l={tx('Name')}><input name="name" required className="input" /></F>
            <button className="btn-ghost" disabled={!dept}>{tx('Add')}</button>
          </form>
        </Section>
      </div>
    </div>
  );
}
