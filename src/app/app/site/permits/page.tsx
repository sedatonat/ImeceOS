import { canWrite } from '@/lib/rights';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { AlertTriangle, ClipboardList } from 'lucide-react';
import { Pill, Section, SidePanel, StatusPill, Stepper, flowSteps, Select, May } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { loadEff } from '@/lib/perms';
import { fmtDateTime, fmtDay, fmtTime } from '@/lib/format';
import { regByKey } from '@/lib/registers';
import Register from '../[reg]/page';
import PermitCrew, { type CrewRow } from './PermitCrew';
import { savePermit, setPermitStatus } from './actions';
import { todayIst } from '@/lib/day';

type SP = { id?: string; q?: string; s?: string; p?: string; t?: string; v?: string; g?: string; yeni?: string };

/** Work permit (PTW): the list comes from the common register screen; the record panel is here because
 *  the permit is linked to an approved risk assessment (JSA), closer and time are recorded, conflicting permits are flagged. */
export default async function Izin(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const r = regByKey('izin')!;
  const { supabase, user, profile } = await requireActive();
  const may = await canWrite(supabase, ['work_permits', 'work_permits:create']);
  const eff = await loadEff(supabase, user.id, profile.role);
  const can = eff.mod('saha/izin');
  const showForm = !!sp.id || sp.yeni === '1';
  const listSp: SP = { ...sp, id: undefined, yeni: undefined };
  const [{ data: conflicts }, cur] = await Promise.all([
    supabase.from('v_ptw_conflicts').select('*').order('overlap_from').limit(200),
    sp.id ? supabase.from('work_permits').select('*').eq('id', sp.id).maybeSingle() : Promise.resolve({ data: null as any }),
  ]);
  const rec: any = cur.data;
  const pairs = (conflicts ?? []).filter((c: any) => c.id < c.other_id);
  const label = (k?: string | null) => r.fields.find((f) => f.key === 'permit_type')?.options?.find(([v]) => v === k)?.[1] ?? k ?? '—';
  const qs = (patch: Partial<SP>) => { const u = new URLSearchParams(); Object.entries({ ...listSp, ...patch }).forEach(([k, v]) => v && u.set(k, v)); const t = u.toString(); return `/app/site/permits${t ? '?' + t : ''}`; };

  return (
    <>
      <Register params={Promise.resolve({ reg: 'izin' })} searchParams={Promise.resolve(listSp)} />
      <div className="space-y-4 px-4 pb-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <Link href="/app/site/permits/risk" className="btn-ghost"><ClipboardList size={15} />{tx('Risk assessments (JSA)')}</Link>
          <span className="text-muted">{tx('An approved JSA is required to open a permit.')}</span>
        </div>
        {pairs.length > 0 && (
          <Section title={<span className="inline-flex items-center gap-2 text-danger"><AlertTriangle size={16} />{tx('Conflicting permits ·')}{' '}{pairs.length}</span>} sub={tx('Live permits that conflict with a hot work / confined space permit at the same place and time. Decide on a joint measure or sequencing.')} pad={false}>
            <ul className="divide-y divide-border">{pairs.slice(0, 20).map((c: any) => (
              <li key={c.id + c.other_id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-[13px]">
                <Link href={qs({ id: c.id })} className="code text-gold hover:underline">{c.number}</Link><Pill tone="warn">{label(c.permit_type)}</Pill>
                <span className="text-muted">×</span>
                <Link href={qs({ id: c.other_id })} className="code text-gold hover:underline">{c.other_number}</Link><Pill tone="warn">{label(c.other_type)}</Pill>
                <span className="text-muted">{c.location} · {fmtDateTime(c.overlap_from)} – {fmtDay(c.overlap_from) === fmtDay(c.overlap_to) ? fmtTime(c.overlap_to) : fmtDateTime(c.overlap_to)}</span>
              </li>))}</ul>
          </Section>)}
      </div>
      {showForm && <PermitPanel may={may} rec={rec} sp={sp} can={can} close={qs({})} conflicts={(conflicts ?? []).filter((c: any) => rec && c.id === rec.id)} label={label} me={user.id} supabase={supabase} />}
    </>
  );
}

async function PermitPanel({ may, rec, sp, can, close, conflicts, label, supabase }: { may: (t: string) => boolean; rec: any; sp: SP; can: { create: boolean; edit: boolean }; close: string; conflicts: any[]; label: (k?: string | null) => string; me: string; supabase: any }) {
  const r = regByKey('izin')!;
  const pid = rec?.project_id ?? sp.p;
  const [{ data: projects }, { data: ras }, closer, crew, mayCrew] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('hse_risk_assessments').select('id, number, title, status, project_id, valid_until').in('status', ['approved', 'draft']).order('created_at', { ascending: false }).limit(300),
    rec?.closed_by ? supabase.from('profiles').select('first_name, last_name, email').eq('id', rec.closed_by).maybeSingle() : Promise.resolve({ data: null }),
    rec ? supabase.rpc('hse_permit_people', { p_permit: rec.id }) : Promise.resolve({ data: [] }),
    rec ? supabase.rpc('has_perm', { p_org: rec.org_id, p_key: 'hse.hse_permit_crew.change' }) : Promise.resolve({ data: false }),
  ]);
  const flow = r.status!.flow;
  const st = rec?.status as string | undefined;
  const ro = rec ? !can.edit || ['closed', 'cancelled'].includes(st!) : !can.create;
  const ra = (ras ?? []).find((x: any) => x.id === rec?.risk_assessment_id);
  const today = todayIst();
  const local = (v?: string | null) => (v ? new Date(new Date(v).getTime() + 3 * 36e5).toISOString().slice(0, 16) : '');
  const H = ({ n, v }: { n: string; v: string }) => <input type="hidden" name={n} value={v} />;
  const Btn = ({ to, children, gold }: { to: string; children: React.ReactNode; gold?: boolean }) => (
    <May write={may('work_permits')}><form action={setPermitStatus}><H n="_id" v={rec.id} /><H n="to" v={to} /><button className={gold ? 'btn-gold !px-3 !py-1.5 text-[12px]' : 'btn-ghost !px-3 !py-1 text-[12px]'}>{children}</button></form></May>);
  return (
    <SidePanel close={close} title={rec ? `${rec.number} · ${label(rec.permit_type)}` : tx('New work permit')}
      sub={rec ? <span className="inline-flex flex-wrap items-center gap-1.5"><StatusPill s={st} label={flow.find(([k]) => k === st)?.[1]} />{conflicts.length > 0 && <Pill tone="danger" dot={false}>{conflicts.length}{' '}{tx('conflict')}</Pill>}<span>{(projects ?? []).find((p: any) => p.id === rec.project_id)?.job_no}</span></span> : r.kicker}>
      {rec && (
        <div className="mb-5 space-y-3 rounded-2xl border border-border bg-surface-2/40 p-3">
          <Stepper steps={flowSteps(flow.filter(([k]) => k !== 'cancelled'), st, { bad: ['suspended'] })} />
          {can.edit && !['closed', 'cancelled'].includes(st!) && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
              {st === 'draft' && <Btn to="open" gold>{tx('Open permit →')}</Btn>}
              {st === 'open' && <Btn to="suspended">{tx('Suspend')}</Btn>}
              {st === 'suspended' && <Btn to="open" gold>{tx('Reopen')}</Btn>}
              <Btn to="cancelled">{tx('Revoke')}</Btn>
            </div>)}
          {can.edit && ['open', 'suspended'].includes(st!) && (
            <May write={may('work_permits')}><form action={setPermitStatus} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
              <H n="_id" v={rec.id} /><H n="to" v="closed" />
              <label className="min-w-[200px] flex-1 text-[12px] text-muted">{tx('Closing note (work finished, area clean, crew withdrawn)')}<input name="close_note" className="input mt-1" /></label>
              <button className="btn-gold !py-1.5 text-[12px]">{tx('Close permit')}</button>
            </form></May>)}
          {st === 'closed' && <p className="text-[13px]">{tx('Closed by')}{' '}<b>{closer.data ? displayName(closer.data) : '—'}</b> · {fmtDateTime(rec.closed_at)}{rec.close_note ? ` · ${rec.close_note}` : ''}</p>}
          {conflicts.map((c) => <p key={c.other_id} className="rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-[12px] text-danger">{tx('Conflict:')}{' '}{c.other_number} ({label(c.other_type)}{tx(') at the same place')}{' '}{fmtDateTime(c.overlap_from)} – {fmtDateTime(c.overlap_to)}</p>)}
        </div>)}
      {rec && (mayCrew.data || !!crew.data?.length) && <PermitCrew permit={rec.id} rows={(crew.data ?? []) as CrewRow[]} editable={!!mayCrew.data && !['closed', 'cancelled'].includes(st!)} />}
      <May write={may('work_permits:create')}><form action={savePermit} className="grid gap-3 sm:grid-cols-2">
        {rec && <H n="_id" v={rec.id} />}
        <label className="text-[12px] text-muted sm:col-span-2">{tx('Project *')}<Select name="project_id" required disabled={ro} defaultValue={pid ?? projects?.[0]?.id ?? ''} className="input mt-1">{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></label>
        <label className="text-[12px] text-muted">{tx('Permit type *')}<select name="permit_type" required disabled={ro} defaultValue={rec?.permit_type ?? ''} className="input mt-1"><option value="">—</option>{r.fields.find((f) => f.key === 'permit_type')!.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-[12px] text-muted">{tx('Place *')}<input name="location" required disabled={ro} defaultValue={rec?.location ?? ''} placeholder={tx('Block A · floor 2 · grid 3-4')} className="input mt-1" /></label>
        <label className="text-[12px] text-muted">{tx('Start')}<input type="datetime-local" name="valid_from" disabled={ro} defaultValue={local(rec?.valid_from)} className="input mt-1" /></label>
        <label className="text-[12px] text-muted">{tx('End')}<input type="datetime-local" name="valid_to" disabled={ro} defaultValue={local(rec?.valid_to)} className="input mt-1" /></label>
        <label className="text-[12px] text-muted sm:col-span-2">{tx('Risk assessment (JSA) — must be approved to open')}
          <Select name="risk_assessment_id" disabled={ro} defaultValue={rec?.risk_assessment_id ?? ''} className="input mt-1"><option value="">—</option>
            {(ras ?? []).filter((x: any) => !pid || x.project_id === pid).map((x: any) => <option key={x.id} value={x.id} disabled={x.status !== 'approved' || (x.valid_until && x.valid_until < today)}>{x.number} · {x.title}{x.status !== 'approved' ? ` ${tx('(pending approval)')}` : x.valid_until && x.valid_until < today ? tx('(expired)') : ''}</option>)}
          </Select></label>
        {ra && <p className="text-[12px] sm:col-span-2"><Link href={`/app/site/permits/risk?id=${ra.id}`} className="text-gold underline">{ra.number}</Link> <StatusPill s={ra.status} label={ra.status === 'approved' ? tx('Signed off') : tx('Draft')} /></p>}
        <label className="text-[12px] text-muted">{tx('Permit issuer')}<input name="issuer" disabled={ro} defaultValue={rec?.issuer ?? ''} className="input mt-1" /></label>
        <label className="text-[12px] text-muted">{tx('Permit holder (responsible)')}<input name="receiver" disabled={ro} defaultValue={rec?.receiver ?? ''} className="input mt-1" /></label>
        <label className="text-[12px] text-muted sm:col-span-2">{tx('Job description and additional measures')}<textarea name="description" rows={3} disabled={ro} defaultValue={rec?.description ?? ''} className="input mt-1" /></label>
        {!ro && <div className="sticky bottom-0 -mx-5 flex items-center gap-2 border-t border-border bg-surface px-5 py-3 sm:col-span-2"><button className="btn-gold">{rec ? tx('Save changes') : tx('Open draft permit')}</button><Link href={close} scroll={false} className="btn-ghost">{tx('Cancel')}</Link></div>}
      </form></May>
    </SidePanel>
  );
}
