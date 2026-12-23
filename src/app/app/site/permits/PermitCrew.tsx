'use client';
import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Pill } from '@/components/ui';
import { fmtDay } from '@/lib/format';
import { tx } from '@/lib/tx';
import { addPerson, findPeople, removePerson, type Found } from './crew-actions';

export type CrewRow = { id: string; employee_id: string; reg_no: string; name: string; title: string | null; training: 'valid' | 'expired' | 'missing'; trained_until: string | null; told: 'manager' | 'hr' | 'nobody' };

/** People working under the permit. Someone whose safety training ran out can be added: a warning stays next to the name. */
export default function PermitCrew({ permit, rows, editable }: { permit: string; rows: CrewRow[]; editable: boolean }) {
  const [q, setQ] = useState(''), [found, setFound] = useState<Found[] | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'warn' | 'danger' } | null>(null);
  const [busy, start] = useTransition();
  const last = useRef('');
  useEffect(() => {
    const term = q.trim(); last.current = term;
    if (term.length < 2) { setFound(null); return; }
    const t = setTimeout(async () => { const r = await findPeople(term); if (last.current === term) setFound(r); }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const add = (p: Found) => start(async () => {
    const r = await addPerson(permit, p.id);
    if (r.error) { setMsg({ text: r.error, tone: 'danger' }); return; }
    setQ('');
    const told = r.told === 'manager' ? tx('The manager was told.') : r.told === 'hr' ? tx('No manager on the employee card, so Human Resources was told.') : tx('Nobody could be told: there is no manager on the employee card.');
    setMsg(r.training === 'expired' ? { text: `${tx('{n} was added, but the safety training has expired.', { n: p.name })} ${told}`, tone: 'warn' }
      : r.training === 'missing' ? { text: tx('{n} was added. No safety training is on record.', { n: p.name }), tone: 'warn' } : { text: tx('{n} was added.', { n: p.name }), tone: 'ok' });
  });
  const remove = (r: CrewRow) => start(async () => { const { error } = await removePerson(permit, r.id); setMsg(error ? { text: error, tone: 'danger' } : { text: tx('{n} was removed.', { n: r.name }), tone: 'ok' }); });
  const on = new Set(rows.map((r) => r.employee_id));
  return (
    <section className="mb-5 rounded-2xl border border-border p-3">
      <h3 className="text-[14px] font-semibold">{tx('People on this permit')} <span className="font-normal text-muted">{rows.length}</span></h3>
      {editable && (
        <div className="mt-2">
          <input type="search" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Add by name or employee no.')} aria-label={tx('Add by name or employee no.')} />
          {found && (found.length ? <ul className="mt-1 divide-y divide-border/70 rounded-xl border border-border">{found.map((p) => (
            <li key={p.id}><button type="button" disabled={busy || on.has(p.id)} onClick={() => add(p)} className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-start text-[13px] hover:bg-gold/5 disabled:opacity-50">
              <span className="min-w-0 flex-1"><b className="block truncate font-medium">{p.name}</b><span className="block truncate text-[12px] text-muted">{[p.reg_no, p.title].filter(Boolean).join(', ')}</span></span><span className="text-[12px] text-muted">{on.has(p.id) ? tx('on the permit') : tx('Add')}</span></button></li>))}</ul>
            : <p className="mt-1 text-[12px] text-muted">{tx('No employee found with this name.')}</p>)}
        </div>)}
      <p role="status" className={msg ? `mt-2 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[13px] ${msg.tone === 'ok' ? 'border-ok/40 bg-ok/10 text-ok' : msg.tone === 'warn' ? 'border-warn/40 bg-warn/10 text-warn' : 'border-danger/40 bg-danger/10 text-danger'}` : 'sr-only'}>{msg && msg.tone !== 'ok' && <AlertTriangle size={15} className="mt-0.5 shrink-0" />}<span>{msg?.text}</span></p>
      {rows.length ? <ul className="mt-2 divide-y divide-border/70">{rows.map((r) => (
        <li key={r.id} className="flex items-center gap-2 py-2 text-[13px]">
          <span className="min-w-0 flex-1"><b className="block truncate font-medium">{r.name}</b><span className="block truncate text-[12px] text-muted">{[r.reg_no, r.title].filter(Boolean).join(', ')}</span></span>
          {r.training === 'expired' ? <Pill tone="danger">{tx('Training expired {d}', { d: fmtDay(r.trained_until) })}</Pill> : r.training === 'missing' ? <Pill tone="warn">{tx('No training on record')}</Pill> : <Pill tone="ok">{tx('Training valid')}</Pill>}
          {editable && <button type="button" disabled={busy} onClick={() => remove(r)} aria-label={tx('Remove {n}', { n: r.name })} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:text-danger"><X size={15} /></button>}
        </li>))}</ul> : <p className="mt-2 text-[12px] text-muted">{tx('Nobody has been added yet.')}</p>}
    </section>
  );
}
