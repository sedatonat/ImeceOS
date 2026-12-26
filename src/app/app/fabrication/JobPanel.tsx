import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import { Empty, Field, Props, Select, SidePanel } from '@/components/ui';
import type { loadVendors } from '@/lib/completions-server';
import type { loadProjects } from '@/lib/design-server';
import { KIND_NAME, KINDS, stagesOf, stepName, WAIT_NAME, WAITS, type Lot, type LotState, type LotSum, type Pace } from '@/lib/fabrication';
import { fmtDay, fmtNum } from '@/lib/format';
import { tx } from '@/lib/tx';
import { closeJob, dropJob, pastePieces, saveJob } from './actions';
import type { SP } from './page';
import { kilos, StatePill, WAIT_BG, WayBar } from './parts';
import { only } from '@/lib/only';

type Job = { l: Lot; s: LotSum; state: LotState; ends: string | null; days: number };

/** One shop job: will it keep its day, where its pieces are, and which crane waits for them. */
export async function JobPanel({ sp, job, pace, can, today, projects, vendors, close, url, pieces, supabase }: {
  sp: SP; job?: Job; pace?: Pace; can: boolean; today: string; projects: Awaited<ReturnType<typeof loadProjects>>; vendors: Awaited<ReturnType<typeof loadVendors>>; close: string; url: (o: Partial<SP>) => string; pieces: (o: Record<string, string | undefined>) => string; supabase: SupabaseClient;
}) {
  if (!job || (sp.edit && can)) return <JobForm job={job?.l} projects={projects} vendors={vendors} order={job?.l.po_id ? (await supabase.from('po').select('number').eq('id', job.l.po_id).maybeSingle()).data?.number : undefined} project={sp.p} close={job ? url({ job: job.l.id }) : close} />;
  const { l, s, state, ends, days } = job;
  if (sp.paste && can) return (
    <SidePanel wide title={tx('Add pieces')} sub={`${l.number} · ${l.title}`} close={url({ job: l.id })}>
      <form action={pastePieces} className="space-y-4"><input type="hidden" name="id" value={l.id} />
        <Field label={tx('Copy the parts list from Excel and paste it here')} hint={tx('Columns that are understood: mark, quantity, name, size, weight, order of erection, zone, drawing, line, note. Without a title row they are read in this order: mark, quantity, name, size, weight, order, zone, drawing.')}><textarea name="text" rows={14} required className="input font-mono text-[12px]" placeholder={tx('Mark\tQty\tName\tSize\tWeight\tOrder\tZone\tDrawing\nK-101\t2\tColumn\tHEB 400\t1480\t1\tAxis 1-4\t20005-STR-DWG-0162')} /></Field>
        <ul className="list-disc space-y-1 ps-5 text-[12px] text-muted"><li>{tx('A quantity above one becomes one piece each: K-101/1, K-101/2.')}</li><li>{tx('A mark that is already in this job is brought up to date; empty cells change nothing.')}</li><li>{tx('A zone that does not exist yet is opened. A drawing has to be in the document register of the project.')}</li></ul>
        <button className="btn-gold w-full">{tx('Add')}</button></form>
    </SidePanel>);
  const [{ data: order }, { data: rest }, { data: zones }] = await Promise.all([l.po_id ? supabase.from('po').select('id, number').eq('id', l.po_id).maybeSingle() : { data: null }, supabase.from('fb_pieces').select('id, zone_id').eq('lot_id', l.id).in('stage', ['todo', 'cut', 'made', 'checked', 'coated']).not('zone_id', 'is', null).order('id'), supabase.from('fb_zones').select('id, name, crane_on').eq('project_id', l.project_id).order('crane_on').order('id')]);
  const wait = (zones ?? []).map((z) => ({ ...z, n: (rest ?? []).filter((p) => p.zone_id === z.id).length })).filter((z) => z.n).sort((a, b) => (a.crane_on ?? '9').localeCompare(b.crane_on ?? '9'));
  const says = state === 'late' ? tx('The last day has passed and {n} pieces are still in the shop.', { n: s.shop }) : state === 'slow' ? tx('{n} pieces passed the inspection in the last four weeks. At that pace the last one is ready on {d}, {k} days after the last day.', { n: pace?.n ?? 0, d: fmtDay(ends), k: days }) : state === 'still' ? tx('No piece passed the inspection in the last four weeks, and {n} are not inspected yet.', { n: s.unseen })
    : ends ? tx('{n} pieces passed the inspection in the last four weeks. At that pace the last one is ready on {d}.', { n: pace?.n ?? 0, d: fmtDay(ends) }) : null;
  return (
    <SidePanel wide title={l.title} sub={[l.number, l.vendor_id ? vendors.name(l.vendor_id) : tx('Our own shop')].join(' · ')} close={close} actions={can && <Link href={url({ job: l.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2"><StatePill state={state} days={days} />{s.fixes > 0 && <Link href={pieces({ p: l.project_id, job: l.id, f: 'fix' })} className="text-[13px] text-danger hover:underline">{tx('{n} pieces need a correction', { n: s.fixes })}</Link>}{s.olds > 0 && <Link href={pieces({ p: l.project_id, job: l.id, f: 'old' })} className="text-[13px] text-danger hover:underline">{tx('{n} pieces follow an older revision', { n: s.olds })}</Link>}</div>
        {says && <p className="text-[14px]">{says}</p>}
        {s.n ? <div><WayBar sum={s} h={14} /><ul className="mt-3 divide-y divide-border/60">{WAITS.filter((w) => s.at[w]).map((w) => <li key={w}><Link href={pieces({ p: l.project_id, job: l.id, at: w })} className="grid grid-cols-[14px_minmax(0,1fr)_auto_84px] items-center gap-3 py-2 text-[13px] hover:text-gold"><span aria-hidden className={`h-[10px] w-[10px] rounded-sm ${WAIT_BG[w] || 'track'}`} /><span>{WAIT_NAME[w]}</span><b className="tabular-nums">{tx('{n} pieces', { n: s.at[w]!.n })}</b><span className="text-end tabular-nums text-muted">{kilos(s.at[w]!.kg)}</span></Link></li>)}</ul></div>
          : <Empty compact title={tx('No piece yet')} text={tx('Paste the parts list: mark, quantity, weight, order of erection and drawing.')} action={can && <Link href={url({ job: l.id, paste: '1' })} scroll={false} className="btn-gold">{tx('Add pieces')}</Link>} />}
        {wait.length > 0 && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Zones that wait for this job')}</p><ul className="divide-y divide-border/60">{wait.map((z) => <li key={z.id}><Link href={`/app/fabrication/zones?id=${z.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-[13px] hover:text-gold"><span className="font-medium">{z.name}</span><span className="text-muted">{tx('{n} pieces still here', { n: z.n })}{z.crane_on ? ` · ${tx('crane on {d}', { d: fmtDay(z.crane_on) })}` : ''}</span></Link></li>)}</ul></div>}
        <Props rows={[[tx('Project'), projects.of(l.project_id)?.name ?? '—'], [tx('Kind'), KIND_NAME[l.kind]], [tx('Steps'), stagesOf(l).slice(1).map((x) => stepName(x, l.kind)).join(' → ')], [tx('Last day of the shop'), l.due_on ? fmtDay(l.due_on) : false], [tx('Purchase order'), order ? <Link href={`/app/orders/${order.id}`} className="text-gold hover:underline">{order.number}</Link> : false], [tx('Weight'), s.kg ? kilos(s.kg) : false], [tx('Note'), l.note ?? false]]} />
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {can && s.n > 0 && <Link href={url({ job: l.id, paste: '1' })} scroll={false} className="btn-gold">{tx('Add pieces')}</Link>}
          {s.n > 0 && <a href={`/api/label/parca/${l.id}`} target="_blank" className="btn-ghost">{tx('Print the QR labels')}</a>}
          {can && <form action={closeJob}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value={url({ job: l.id, v: l.closed_on ? undefined : 'closed' })} />{l.closed_on ? <button className="btn-ghost">{tx('Open again')}</button> : <><input type="hidden" name="on" value={today} /><ConfirmButton className="btn-ghost" title={tx('Close this job?')} message={s.shop ? tx('{n} pieces have not left the shop yet. They stay as they are.', { n: s.shop }) : tx('It leaves the list of open jobs.')} confirmLabel={tx('Close it')}>{tx('Close the job')}</ConfirmButton></>}</form>}
          {can && s.n === (s.at.begin?.n ?? 0) && <form action={dropJob}><input type="hidden" name="id" value={l.id} /><DeleteButton what={l.title} whole={s.n > 0} className="btn-ghost text-danger">{tx('Delete')}</DeleteButton></form>}
        </div>
      </div>
    </SidePanel>);
}

function JobForm({ job, projects, vendors, order, project, close }: { job?: Lot; projects: Awaited<ReturnType<typeof loadProjects>>; vendors: Awaited<ReturnType<typeof loadVendors>>; order?: string; project?: string; close: string }) {
  return (
    <SidePanel wide title={job ? tx('Edit the shop job') : tx('New shop job')} sub={job?.number ?? tx('What one maker produces: a parts list is added in the next step')} close={close}>
      <form action={saveJob} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {job ? <input type="hidden" name="id" value={job.id} /> : <Field label={tx('Project')} required wide><Select name="project_id" required defaultValue={project ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></Field>}
        <Field label={tx('What is made')} required wide><input name="title" required maxLength={160} defaultValue={job?.title} placeholder={tx('Main girders, axis P3 to P6')} className="input" /></Field>
        <Field label={tx('Kind')}><Select name="kind" defaultValue={job?.kind ?? 'steel'} className="input">{KINDS.map((k) => <option key={k} value={k}>{KIND_NAME[k]}</option>)}</Select></Field>
        <Field label={tx('Last day of the shop')} hint={tx('The day the last piece has to be finished')}><DateField name="due_on" defaultValue={job?.due_on ?? ''} /></Field>
        <Field label={tx('Who makes it')} hint={tx('Empty: our own shop')}><Select name="vendor_id" defaultValue={job?.vendor_id ?? ''} className="input"><option value="">{tx('Our own shop')}</option>{vendors.list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
        <Field label={tx('Number of the purchase order')}><input name="po" maxLength={60} defaultValue={order ?? ''} className="input" /></Field>
        <fieldset className="space-y-2 rounded-xl border border-border p-3 text-[13px] sm:col-span-2"><legend className="px-1 text-[12px] text-muted">{tx('Steps that are followed')}</legend>
          <label className="flex items-start gap-2"><input type="checkbox" name="has_cut" defaultChecked={job?.has_cut ?? true} className="mt-0.5" /><span>{tx('Cutting is a step of its own')}<span className="block text-[12px] text-muted">{tx('Does not apply to precast concrete')}</span></span></label>
          <label className="flex items-start gap-2"><input type="checkbox" name="has_coat" defaultChecked={job?.has_coat ?? true} className="mt-0.5" /><span>{tx('Painted or galvanised after the inspection')}</span></label></fieldset>
        <Field label={tx('Note')} wide><textarea name="note" rows={3} maxLength={1000} defaultValue={job?.note ?? ''} className="input" /></Field>
        <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
      </form>
    </SidePanel>);
}
