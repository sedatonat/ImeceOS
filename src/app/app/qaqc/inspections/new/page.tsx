import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Field, FormBar, FormSection, MoreFields } from '@/components/ui';
import { DISC, KIND, QC, addDays, isHold, today } from '@/lib/qaqc';
import { Head, LocSelect, NotInstalled, Point, VendorSelect, lookups } from '../../ui';
import { createInspection } from '../../actions';

export const dynamic = 'force-dynamic';

/** Inspection request form. If an ITP activity is selected, type, checklist, company and WPS come from it; previous hold points are shown. */
export default async function NewInspection(props: { searchParams: Promise<{ kind?: string; activity?: string; loc?: string; p?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const kind = sp.kind && KIND[sp.kind] ? sp.kind : 'WIR';
  const [it, ac, cl, po, rv, st, dept] = await Promise.all([
    supabase.from('qc_itps').select('id, number, title, project_id, status').eq('is_template', false).in('status', ['APPROVED', 'APPROVED_NOTES']).order('number'),
    supabase.from('qc_itp_activities').select('id, itp_id, seq, activity, form_type, p_qc, p_consultant, p_client, p_third').order('seq'),
    supabase.from('qc_checklists').select('id, code, name, form_type').eq('is_active', true).order('code'),
    kind === 'MIR' ? supabase.from('po_lines_r').select('id, po_id, item_no, description, qty, unit, po:po_id(number, project_id, vendor_id)').eq('deleted', false).limit(400) : Promise.resolve({ data: [] as any[] }),
    supabase.from('dc_revisions').select('id, rev, document:document_id(number, title, project_id, discipline)').eq('state', 'current').limit(500),
    supabase.from('qc_settings').select('value').eq('key', 'notice_hours').maybeSingle(),
    supabase.rpc('qc_is_dept'),
  ]);
  const itps = it.data ?? [], acts = (ac.data ?? []).filter((a: any) => itps.some((i: any) => i.id === a.itp_id));
  const sel = acts.find((a: any) => a.id === sp.activity);
  const prior = sel ? acts.filter((a: any) => a.itp_id === sel.itp_id && Number(a.seq) < Number(sel.seq) && isHold(a)) : [];
  const { data: passed } = prior.length ? await supabase.from('qc_activity_status').select('activity_id, location_id, result').in('activity_id', prior.map((a: any) => a.id)) : { data: [] as any[] };
  const hrs = (st.data?.value as any)?.[kind] ?? 24;
  const minDate = new Date(Date.now() + hrs * 3600e3).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

  return (
    <div className="min-w-0">
      <Head kicker={tx('new request')} title={tx('{kind} request', { kind: KIND[kind].l })} sub={KIND[kind].desc} />
      <div className="flex flex-wrap gap-1.5 px-4 pt-4 sm:px-6">{Object.entries(KIND).map(([k, v]) => <Link key={k} href={`${QC}/inspections/new?kind=${k}`} className={`rounded-lg px-3 py-1.5 text-[13px] ${k === kind ? 'bg-ink font-medium text-canvas' : 'bg-surface-2 text-muted'}`}>{v.short} · {v.l}</Link>)}</div>
      <form action={createInspection} className="px-4 sm:px-6">
        <input type="hidden" name="kind" value={kind} />
        <FormSection n={1} title={tx('ITP activity')} hint={tx('Select the activity in an approved ITP: type, checklist, company and WPS come from it. A request cannot be sent if the previous hold point (H) has not received A/B at the same location.')}>
          <Field label={tx('Activity')} wide>
            <select name="activity_id" defaultValue={sp.activity ?? ''} className="input">
              <option value="">{tx('— Request without ITP —')}</option>
              {itps.map((i: any) => (
                <optgroup key={i.id} label={`${i.number} · ${i.title} (${L.pj[i.project_id]?.job_no ?? ''})`}>
                  {acts.filter((a: any) => a.itp_id === i.id && (kind === 'WIR' ? ['WIR', 'SURV'].includes(a.form_type) : a.form_type === kind)).map((a: any) => <option key={a.id} value={a.id}>{Number(a.seq)} · {a.activity}{isHold(a) ? '  [H]' : ''}</option>)}
                </optgroup>))}
            </select>
          </Field>
          {sel && (
            <div className="sm:col-span-full rounded-xl border border-border p-3 text-[12px]">
              <p className="font-medium">{tx('Previous hold points')}</p>
              {prior.length ? <ul className="mt-1 space-y-1">{prior.map((a: any) => { const ok = (passed ?? []).filter((x: any) => x.activity_id === a.id && ['A', 'B'].includes(x.result)); return (
                <li key={a.id} className="flex items-center gap-2"><Point v="H" /><span className="flex-1">{Number(a.seq)} · {a.activity}</span><span className={ok.length ? 'text-ok' : 'text-danger'}>{ok.length ? tx('passed at {v0} locations', { v0: ok.length }) : tx('not passed yet')}</span></li>); })}</ul>
                : <p className="text-muted">{tx('There is no hold point before this activity.')}</p>}
            </div>)}
        </FormSection>
        <FormSection n={2} title={tx('What, where')} hint={tx('If you select the location, the subsystem (handover unit) is found automatically; in requests coming from a QR it is already selected.')}>
          <Field label={tx('Title')} hint={tx('If left empty: activity name + location code')} wide><input name="title" className="input" placeholder={kind === 'MIR' ? tx('Ø16–Ø25 B500C rebar · 42 t') : tx('Column rebar · A-K3')} /></Field>
          <Field label={tx('Project')}><select name="project_id" defaultValue={sp.p ?? L.projects[0]?.id} className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
          <Field label={tx('Site location')}><LocSelect locations={L.locations} projects={L.projects} value={sp.loc} /></Field>
          <Field label={tx('Company (performing / delivering)')}><VendorSelect vendors={L.vendors} /></Field>
          {kind === 'MIR' && (
            <>
              <Field label={tx('Order line')} wide>
                <select name="po_line_id" className="input"><option value="">—</option>{(po.data ?? []).map((l: any) => <option key={l.id} value={l.id}>{l.po?.number} · {Number(l.item_no)} · {l.description} ({Number(l.qty)} {l.unit})</option>)}</select>
              </Field>
              <Field label={tx('Quantity received')}><input name="qty" inputMode="decimal" className="input" /></Field>
              <Field label={tx('Unit')}><input name="unit" className="input" placeholder={tx('TON')} /></Field>
            </>)}
          <MoreFields what={[tx('Location (free text)'), tx('Discipline'), tx('WPS (work package)')].join(', ')}>
            <Field label={tx('Location (free text)')} hint={tx('Places without a QR')}><input name="location_text" className="input" placeholder={tx('Grid 3-5 / B-D, level +7.20')} /></Field>
            <Field label={tx('Discipline')}><select name="discipline" className="input"><option value="">{tx('From ITP')}</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tx('WPS (work package)')}><input name="wps_code" className="input" placeholder="03.01" /></Field>
          </MoreFields>
        </FormSection>
        <FormSection n={3} title={tx('Control and drawing')} hint={tx('Select the current revision of the applied drawing: a request cannot be sent with a superseded revision or one with review code C (D-07).')}>
          <Field label={tx('Checklist')}><select name="checklist_id" className="input"><option value="">{tx('From ITP / none')}</option>{(cl.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></Field>
          <Field label={tx('Drawing revision (DCC)')}><select name="dc_revision_id" className="input"><option value="">—</option>{(rv.data ?? []).map((r: any) => <option key={r.id} value={r.id}>{r.document?.number} rev {r.rev} · {r.document?.title}</option>)}</select></Field>
          <Field label={tx('Description')} wide><textarea name="description" rows={3} className="input" placeholder={tx('Scope, element numbers, pour volume, test pack…')} /></Field>
        </FormSection>
        <FormSection n={4} title={tx('Timing')} hint={tx('The consultant is notified at least {hrs} hours in advance (Settings). A shorter request is marked as “short notice”.', { hrs })}>
          <Field label={tx('Inspection day')}><DateField name="planned_date" defaultValue={minDate > today() ? minDate : addDays(today(), 1)} className="input" /></Field>
          <Field label={tx('Time of day')}><input type="time" name="planned_time" defaultValue="09:00" className="input" /></Field>
          {dept.data && <Field label={tx('Request hold point override (Quality only)')} hint={tx('If you write a reason, the request first goes to the Quality manager for approval (two levels); once approved the consultant is notified. If there is no block, the reason is ignored.')} wide><input name="hold_override" className="input" placeholder={tx('e.g. written approval of the consultant · letter no')} /></Field>}
        </FormSection>
        <FormBar note={tx('A sent request appears in the consultant / Quality calendar.')}>
          <button name="go" value="draft" className="btn-ghost">{tx('Save draft')}</button>
          <button name="go" value="submit" className="btn-gold">{tx('Send')}</button>
        </FormBar>
      </form>
    </div>
  );
}
