import { needsOther } from '@/lib/approval';
import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { Search } from 'lucide-react';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Pill, Section, SidePanel, StatusPill, StatusTabs, type Tone } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { decideRa, deleteRa, saveRa, saveRaItem } from '../actions';
import { todayIst } from '@/lib/day';
import DeleteButton from '@/components/DeleteButton';

type SP = { id?: string; s?: string; q?: string; p?: string; yeni?: string };
const ST: [string, string][] = L([['draft', 'Draft'], ['approved', 'Signed off'], ['rejected', 'Was rejected'], ['superseded', 'Invalid']]);
const stLabel = (k: string) => ST.find(([x]) => x === k)?.[1] ?? k;
/** 5×5 matrix: 1–4 low, 5–9 medium, 10–14 high, 15–25 unacceptable. */
const band = (n: number): [Tone, string] => (n >= 15 ? ['danger', tx('Unacceptable')] : n >= 10 ? ['warn', tx('High')] : n >= 5 ? ['gold', tx('Medium')] : ['ok', tx('Low')]);
const LV = [1, 2, 3, 4, 5];

/** Risk assessment (JSA): hazard → likelihood × severity → control → residual risk. No work permit without an approved JSA. */
export default async function RiskAnalizleri(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const { data: orgId } = await supabase.rpc('current_org');
  const perm = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: orgId, p_key: k })).data;
  const [{ data: all }, { data: projects }, canCreate, canEdit, canDecide, canDel] = await Promise.all([
    supabase.from('hse_risk_assessments').select('*, hse_risk_items(risk_score, residual_score)').order('created_at', { ascending: false }).limit(1000),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    perm('hse.hse_risk_assessments.create'), perm('hse.hse_risk_assessments.change'), perm('hse.hse_risk_assessments.decide'), perm('hse.hse_risk_assessments.delete'),
  ]);
  const projName = new Map((projects ?? []).map((p) => [p.id, `${p.job_no} · ${p.name}`]));
  const needle = sp.q?.toLocaleLowerCase('tr-TR').trim();
  const pre = (all ?? []).filter((x) => (!sp.p || x.project_id === sp.p) && (!needle || `${x.number} ${x.title} ${x.activity ?? ''} ${x.location ?? ''}`.toLocaleLowerCase('tr-TR').includes(needle)));
  const rows = pre.filter((x) => !sp.s || x.status === sp.s);
  const href = (patch: Partial<SP>) => { const u = new URLSearchParams(); Object.entries({ s: sp.s, q: sp.q, p: sp.p, ...patch }).forEach(([k, v]) => v && u.set(k, v)); const t = u.toString(); return `/app/site/permits/risk${t ? '?' + t : ''}`; };
  const chips = [sp.q ? { label: <>“{sp.q}”</>, href: href({ q: undefined }) } : null, sp.p ? { label: <>{tx('Project:')}{' '}{projName.get(sp.p)}</>, href: href({ p: undefined }) } : null].filter(Boolean) as { label: any; href: string }[];
  const maxOf = (x: any, k: 'risk_score' | 'residual_score') => Math.max(0, ...(x.hse_risk_items ?? []).map((i: any) => Number(i[k])));
  const today = todayIst();

  const [{ data: rec }, { data: items }] = sp.id
    ? await Promise.all([supabase.from('hse_risk_assessments').select('*').eq('id', sp.id).maybeSingle(), supabase.from('hse_risk_items').select('*').eq('assessment_id', sp.id).order('sort').order('risk_score', { ascending: false })])
    : [{ data: null as any }, { data: [] as any[] }];
  const ids = rec ? [rec.prepared_by, rec.approved_by].filter(Boolean) : [];
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] as any[] };
  const who = (id?: string | null) => { const p = (people ?? []).find((x: any) => x.id === id); return p ? displayName(p) : '—'; };
  const { data: permits } = rec ? await supabase.from('work_permits').select('id, number, permit_type, status').eq('risk_assessment_id', rec.id) : { data: [] as any[] };
  const draft = rec?.status === 'draft', own = await needsOther(supabase, user.id, [draft ? rec.prepared_by : null], 'hse.hse_risk_assessments.decide');
  const H = ({ n, v }: { n: string; v: string }) => <input type="hidden" name={n} value={v} />;
  const Lv = ({ name, v, req }: { name: string; v?: number | null; req?: boolean }) => <select name={name} required={req} defaultValue={v ?? ''} className="input !w-14 !px-1 !py-1 text-[12px]">{!req && <option value="">—</option>}{LV.map((n) => <option key={n} value={n}>{n}</option>)}</select>;

  return (
    <div>
      <PageHead title={tx('Risk assessments (JSA)')} kicker={tx('HSE · job safety analysis · prerequisite of a work permit')} back={{ href: '/app/site/permits', label: tx('Work permits') }}
        sub={tx('For each hazard likelihood (1–5) × severity (1–5) = risk score. If the residual risk after controls is 15 or more, the assessment cannot be approved. The author cannot approve; an approved assessment cannot be changed, a new one is prepared.')}>
        {canCreate && <Link href={href({ yeni: '1', id: undefined })} scroll={false} className="btn-gold">{tx('+ New risk assessment')}</Link>}
      </PageHead>
      <div className="space-y-3 p-4 sm:p-6">
        <StatusTabs cur={sp.s ?? ''} href={(k) => href({ s: k || undefined })} tabs={[{ k: '', l: tx('All'), n: pre.length }, ...ST.map(([k, l]) => ({ k, l, n: pre.filter((x) => x.status === k).length, tone: (k === 'approved' ? 'ok' : k === 'rejected' ? 'danger' : 'muted') as Tone }))]} />
        <form className="flex flex-wrap items-center gap-2">
          {sp.s && <H n="s" v={sp.s} />}
          <span className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-xs"><Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q} placeholder={tx('Search no, title, job, place…')} className="w-full bg-transparent py-2 text-sm outline-none" /></span>
          {(projects?.length ?? 0) > 1 && <select name="p" defaultValue={sp.p ?? ''} className="input !w-auto max-w-[220px]"><option value="">{tx('All projects')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>}
          <button className="btn-ghost !py-2">{tx('Search')}</button>
        </form>
        <FilterChips chips={chips} clear={chips.length > 1 ? '/app/site/permits/risk' : undefined} />
        <section className="card overflow-x-auto">
          {rows.length ? (
            <table className="tbl tbl-sticky min-w-full">
              <thead><tr><th>{tx('No.')}</th><th>{tx('Title')}</th><th>{tx('Project')}</th><th className="text-end">{tx('Hazard')}</th><th>{tx('Highest risk')}</th><th>{tx('Residual risk')}</th><th>{tx('Validity')}</th><th>{tx('Status')}</th></tr></thead>
              <tbody>{rows.map((x) => { const [t1, l1] = band(maxOf(x, 'risk_score')), [t2, l2] = band(maxOf(x, 'residual_score')); return (
                <tr key={x.id} className={sp.id === x.id ? '[&>td]:!bg-gold/10' : ''}>
                  <td className="code"><Link href={href({ id: x.id })} scroll={false} className="text-gold hover:underline">{x.number ?? '—'}</Link></td>
                  <td><Link href={href({ id: x.id })} scroll={false} className="font-medium hover:text-gold">{x.title}</Link>{x.location && <span className="block text-[12px] text-muted">{x.location}</span>}</td>
                  <td className="text-[12px] text-muted">{projName.get(x.project_id)}</td>
                  <td className="num">{(x.hse_risk_items ?? []).length}</td>
                  <td>{(x.hse_risk_items ?? []).length ? <Pill tone={t1}>{maxOf(x, 'risk_score')} · {l1}</Pill> : '—'}</td>
                  <td>{(x.hse_risk_items ?? []).length ? <Pill tone={t2}>{maxOf(x, 'residual_score')} · {l2}</Pill> : '—'}</td>
                  <td className={`whitespace-nowrap ${x.valid_until && x.valid_until < today ? 'text-danger' : 'text-muted'}`}>{x.valid_until ? fmtDate(x.valid_until) : '—'}</td>
                  <td><StatusPill s={x.status} label={stLabel(x.status)} /></td>
                </tr>); })}</tbody>
            </table>
          ) : <Empty title={chips.length || sp.s ? tx('No assessment matches the filter') : tx('No risk assessment yet')} text={tx('Before permit-required work such as hot work, work at height or confined space, write the hazards and controls.')} action={canCreate ? <Link href={href({ yeni: '1' })} className="btn-gold">{tx('+ Open the first assessment')}</Link> : undefined} />}
        </section>
      </div>

      {(rec || sp.yeni === '1') && (
        <SidePanel wide close={href({ id: undefined, yeni: undefined })} title={rec ? `${rec.number ?? ''} · ${rec.title}` : tx('New risk assessment')}
          sub={rec ? <span className="inline-flex flex-wrap items-center gap-1.5"><StatusPill s={rec.status} label={stLabel(rec.status)} /><span>{projName.get(rec.project_id)}</span><span>{tx('author')}{' '}{who(rec.prepared_by)}</span>{rec.approved_at && <span>· {rec.status === 'rejected' ? tx('rejected by') : tx('approved by')} {who(rec.approved_by)} {fmtDateTime(rec.approved_at)}</span>}</span> : tx('Title and project first; hazard lines are added later')}>
          <form action={saveRa} className="grid gap-3 sm:grid-cols-2">
            {rec && <H n="_id" v={rec.id} />}
            <label className="text-[12px] text-muted sm:col-span-2">{tx('Title *')}<input name="title" required disabled={!!rec && (!draft || !canEdit)} defaultValue={rec?.title ?? ''} placeholder={tx('e.g. Pipeline welding works – Block A')} className="input mt-1" /></label>
            <label className="text-[12px] text-muted">{tx('Project *')}<select name="project_id" required disabled={!!rec && (!draft || !canEdit)} defaultValue={rec?.project_id ?? sp.p ?? projects?.[0]?.id} className="input mt-1">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
            <label className="text-[12px] text-muted">{tx('Valid until')}<DateField name="valid_until" defaultValue={rec?.valid_until ?? ''} disabled={!!rec && (!draft || !canEdit)} className="input mt-1" /></label>
            <label className="text-[12px] text-muted">{tx('Job / activity')}<input name="activity" disabled={!!rec && (!draft || !canEdit)} defaultValue={rec?.activity ?? ''} className="input mt-1" /></label>
            <label className="text-[12px] text-muted">{tx('Place')}<input name="location" disabled={!!rec && (!draft || !canEdit)} defaultValue={rec?.location ?? ''} className="input mt-1" /></label>
            {(rec ? draft && canEdit : canCreate) && <div className="sm:col-span-2"><button className="btn-ghost">{rec ? tx('Save title') : tx('Open assessment')}</button></div>}
          </form>

          {rec && (
            <div className="mt-5 space-y-4 border-t border-border pt-4">
              <p className="font-semibold">{tx('Hazards and controls ·')}{' '}{(items ?? []).length}</p>
              <div className="overflow-x-auto">
                <table className="tbl min-w-full text-[12px]">
                  <thead><tr><th>{tx('Hazard')}</th><th>{tx('Consequence')}</th><th className="text-center">{tx('L×S')}</th><th>{tx('Risk')}</th><th>{tx('Control measure')}</th><th className="text-center">{tx('Residual L×S')}</th><th>{tx('Residual')}</th>{draft && canEdit && <th />}</tr></thead>
                  <tbody>{(items ?? []).map((i: any) => { const [t1] = band(i.risk_score), [t2, l2] = band(i.residual_score); return (
                    <tr key={i.id}>
                      <td className="font-medium">{i.hazard}</td><td className="text-muted">{i.consequence ?? '—'}</td>
                      <td className="text-center tabular-nums">{i.likelihood}×{i.severity}</td><td><Pill tone={t1} dot={false}>{i.risk_score}</Pill></td>
                      <td className="max-w-[220px]">{i.controls}</td>
                      <td className="text-center tabular-nums">{i.residual_likelihood ?? i.likelihood}×{i.residual_severity ?? i.severity}</td><td><Pill tone={t2} dot={false}>{i.residual_score} · {l2}</Pill></td>
                      {draft && canEdit && <td><form action={saveRaItem}><H n="assessment_id" v={rec.id} /><H n="_id" v={i.id} /><DeleteButton what={i.hazard} className="text-[11px] text-muted hover:text-danger" name="_delete" value="1">{tx('Delete')}</DeleteButton></form></td>}
                    </tr>); })}</tbody>
                </table>
              </div>
              {draft && canEdit && (
                <form action={saveRaItem} className="grid gap-2 rounded-xl border border-border bg-surface-2/40 p-3 sm:grid-cols-6">
                  <H n="assessment_id" v={rec.id} />
                  <input name="hazard" required placeholder={tx('Hazard *')} className="input !py-1.5 text-[12px] sm:col-span-3" />
                  <input name="consequence" placeholder={tx('Possible consequence')} className="input !py-1.5 text-[12px] sm:col-span-3" />
                  <label className="flex items-center gap-1 text-[11px] text-muted">{tx('Likelihood')}<Lv name="likelihood" req /></label>
                  <label className="flex items-center gap-1 text-[11px] text-muted">{tx('Consequence severity')}<Lv name="severity" req /></label>
                  <textarea name="controls" required rows={2} placeholder={tx('Control * (fire watch, gas test, LOTO…)')} className="input !py-1.5 text-[12px] sm:col-span-4" />
                  <label className="flex items-center gap-1 text-[11px] text-muted">{tx('Residual likelihood')}<Lv name="residual_likelihood" /></label>
                  <label className="flex items-center gap-1 text-[11px] text-muted">{tx('Residual severity')}<Lv name="residual_severity" /></label>
                  <div className="sm:col-span-4"><button className="btn-gold !py-1.5 text-[12px]">{tx('Add line')}</button></div>
                </form>)}

              <Section title={tx('Decision')} sub={draft ? tx('An authorised person other than the author approves or rejects') : rec.decision_note ? tx('Note: {v0}', { v0: rec.decision_note }) : undefined}>
                {draft && canDecide && !own ? (
                  <form action={decideRa} className="flex flex-wrap items-end gap-2">
                    <H n="_id" v={rec.id} />
                    <label className="min-w-[200px] flex-1 text-[12px] text-muted">{tx('Decision note')}<input name="decision_note" className="input mt-1" /></label>
                    <button name="to" value="approved" className="btn-gold !py-1.5 text-[12px]">{tx('Approve')}</button>
                    <button name="to" value="rejected" className="btn-ghost !py-1.5 text-[12px]">{tx('Reject')}</button>
                  </form>
                ) : draft ? <p className="text-[12px] text-muted">{own ? tx('You cannot approve your own assessment; send it to another authorised person.') : tx('You do not have approval permission.')}</p> : null}
                {rec.status === 'approved' && canEdit && <form action={decideRa} className="mt-2"><H n="_id" v={rec.id} /><H n="to" v="superseded" /><button className="btn-ghost !py-1 text-[12px]">{tx('Invalidate (a new one will be prepared)')}</button></form>}
                {rec.status === 'rejected' && canEdit && <form action={decideRa} className="mt-2"><H n="_id" v={rec.id} /><H n="to" v="draft" /><button className="btn-ghost !py-1 text-[12px]">{tx('Move to draft for correction')}</button></form>}
              </Section>

              {(permits ?? []).length > 0 && <p className="text-[12px] text-muted">{tx('Linked permits:')}{' '}{(permits ?? []).map((w: any) => <Link key={w.id} href={`/app/site/permits?id=${w.id}`} className="me-2 code text-gold underline">{w.number}</Link>)}</p>}
              {draft && canDel && <form action={deleteRa} className="text-end"><H n="_id" v={rec.id} /><DeleteButton what={rec.title} className="text-[12px] text-muted hover:text-danger" whole>{tx('Delete draft')}</DeleteButton></form>}
            </div>)}
        </SidePanel>)}
    </div>
  );
}
