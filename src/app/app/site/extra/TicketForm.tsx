'use client';
import { useMemo, useState } from 'react';
import DateField from '@/components/DateField';
import TicketLines, { type LineDraft } from '@/components/TicketLines';
import { Field, Select } from '@/components/ui';
import type { Crew, Ticket } from '@/lib/site-day';
import { tx } from '@/lib/tx';
import { saveTicket } from './actions';

type Name = { id: string; name: string };
/** A ticket in one minute: for whom, what, and who worked how long with what. */
export default function TicketForm({ projects, vendors, crews, today, t, lines, from }: {
  projects: { id: string; job_no: string; name: string }[]; vendors: Name[]; crews: Pick<Crew, 'project_id' | 'crew'>[]; today: string; t?: Partial<Ticket>; lines?: LineDraft[]; from?: { id: string; number: string };
}) {
  const [project, setProject] = useState(t?.project_id ?? ''), [side, setSide] = useState<'client' | 'firm'>(t?.side ?? 'client');
  const here = useMemo(() => crews.filter((c) => c.project_id === project).map((c) => c.crew), [crews, project]);
  return (
    <form action={saveTicket} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {t?.id && <input type="hidden" name="id" value={t.id} />}{from && <input type="hidden" name="instruction_id" value={from.id} />}<input type="hidden" name="side" value={side} />
      <Field label={tx('Project')} required wide>{t?.id ? <><input type="hidden" name="project_id" value={project} /><p className="py-1 text-[14px]">{projects.find((p) => p.id === project)?.name}</p></>
        : <select name="project_id" required value={project} onChange={(e) => setProject(e.target.value)} className="input"><option value="" disabled>{tx('Choose')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>}</Field>
      <fieldset className="sm:col-span-2"><legend className="label">{tx('Who pays for it in the end?')}</legend><div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">{([['client', tx('The client'), tx('We did something outside our contract')], ['firm', tx('We do'), tx('A firm did something outside its contract')]] as const).map(([k, l, sub]) => (
        <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)} className={`rounded-lg border px-3 py-2 text-start text-[13px] ${side === k ? 'border-gold bg-gold/10' : 'border-border bg-canvas'}`}><b className="block font-semibold">{l}</b><span className="text-[12px] text-muted">{sub}</span></button>))}</div></fieldset>
      {side === 'firm' && <Field label={tx('Which firm did it?')} required wide><Select name="vendor_id" required defaultValue={t?.vendor_id ?? ''} className="input"><option value="" disabled>{tx('Choose')}</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>}
      <Field label={tx('What was done')} required wide><textarea name="work" required rows={3} maxLength={2000} defaultValue={t?.work ?? ''} className="input" placeholder={tx('e.g. The fence at gate 2 was moved 4 metres')} /></Field>
      <Field label={tx('Day')} required><DateField name="work_date" required max={today} defaultValue={t?.work_date ?? today} /></Field>
      <Field label={tx('Who asked for it')}><input name="asked_by" maxLength={160} defaultValue={t?.asked_by ?? ''} className="input" placeholder={tx('Name and duty')} /></Field>
      <Field label={tx('Where')}><input name="place" maxLength={200} defaultValue={t?.place ?? ''} className="input" /></Field>
      {side === 'client' && <Field label={tx('Our crew')} hint={tx('These hours do not count against the result of the crew')}><select key={project} name="crew" defaultValue={t?.crew ?? ''} className="input"><option value="">—</option>{[...new Set([...here, ...(t?.crew ? [t.crew] : [])])].map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>}
      <div className="sm:col-span-2"><p className="label mb-1">{tx('Hours, machines and material')} *</p><TicketLines start={lines} people={here} /></div>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
    </form>
  );
}
