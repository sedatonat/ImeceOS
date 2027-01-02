import type { SupabaseClient } from '@supabase/supabase-js';
import Link from 'next/link';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import Files from '@/components/Files';
import SignPad from '@/components/SignPad';
import { Field, Pill, Props, SidePanel, type Tone } from '@/components/ui';
import { fetchAll } from '@/lib/fetch-all';
import { loadPeople } from '@/lib/claims-server';
import { fmtDay, fmtNum, fmtTime, amountInput, decimalInput } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { loadCrews, loadTicketLines } from '@/lib/site-day-server';
import { LINE_KIND, TICKET_STATUS, type Ticket, type TicketLine } from '@/lib/site-day';
import { tx } from '@/lib/tx';
import { closeTicket, deleteTicket, priceTicket, signTicket } from './actions';
import TicketForm from './TicketForm';

type Named = { id: string; job_no: string; name: string };
/** One line as people say it: 3 people × 4 hours. */
export const lineText = (l: TicketLine) => (l.kind === 'material' ? `${fmtNum(l.qty, 2)} ${l.unit}` : Number(l.people) === 1 ? tx('{h} hours', { h: fmtNum(l.qty, 1) }) : tx('{n} × {h} hours = {t}', { n: fmtNum(l.people, 0), h: fmtNum(l.qty, 1), t: fmtNum(l.total, 1) }));

/** Everything about one ticket: what was done, the signature, the price, and the change it became. */
export default async function TicketPanel({ s, t, today, rights, price, tone, project, projects, vendors, close }: {
  s: SupabaseClient; t: Ticket; today: string; rights: Set<string>; price: boolean; tone: Tone; project: Named | null; projects: Named[]; vendors: { list: { id: string; name: string }[]; name: (id?: string | null) => string | null }; close: string;
}) {
  const create = rights.has('saha.tickets.create'), decide = rights.has('saha.tickets.decide') && price, waiting = t.status === 'open' || t.status === 'refused', toPass = t.status === 'signed' || t.status === 'refused';
  const [lines, people, drawn, prices, hints, wps, events, change, instruction, signers, crews] = await Promise.all([
    loadTicketLines(s, t.id), loadPeople(s), t.signed_how === 'screen' ? s.from('st_tickets').select('signature').eq('id', t.id).maybeSingle().then((r) => (r.data?.signature ?? null) as string | null) : null,
    price ? s.from('st_ticket_prices').select('line_id, rate, st_ticket_lines!inner(ticket_id)').eq('st_ticket_lines.ticket_id', t.id).then((r) => new Map((r.data ?? []).map((x) => [x.line_id as string, Number(x.rate)]))) : new Map<string, number>(),
    decide && toPass ? s.rpc('st_rate_hints', { p_ticket: t.id }).then((r) => new Map(((r.data ?? []) as { line_id: string; rate: number; number: string; work_date: string }[]).map((h) => [h.line_id, h]))) : new Map<string, { rate: number; number: string; work_date: string }>(),
    decide && toPass ? fetchAll<{ code: string; name: string }>(() => s.from('wps_nodes').select('code, name'), 'code').then((r) => r.data) : [],
    decide && toPass ? s.from('fin_change_events').select('id, number, title').eq('project_id', t.project_id).eq('status', 'open').order('number', { ascending: false }).limit(100).then((r) => (r.data ?? []) as { id: string; number: string; title: string }[]) : [],
    t.event_id ? s.from('fin_change_events').select('id, number, title').eq('id', t.event_id).maybeSingle().then((r) => r.data) : null,
    t.instruction_id ? s.from('ct_instructions').select('id, number').eq('id', t.instruction_id).maybeSingle().then((r) => r.data) : null,
    waiting && create ? s.from('st_tickets').select('signer, signer_role').eq('project_id', t.project_id).eq('side', t.side).not('signer', 'is', null).order('signed_at', { ascending: false }).limit(30).then((r) => [...new Map((r.data ?? []).map((x) => [x.signer as string, x.signer_role as string | null])).entries()]) : [],
    waiting && create ? loadCrews(s) : [],
  ]);
  const rate = (l: TicketLine) => prices.get(l.id) ?? null, cost = lines.reduce((a, l) => a + Number(l.total) * (rate(l) ?? 0), 0), priced = lines.every((l) => rate(l) !== null);
  const letter = tx('On {d} we did the following work{p} at the request of {w}, ticket {n}:\n{t}\n{l}\nPlease confirm it within three days. We will claim its cost and time in line with the contract.', { d: fmtDay(t.work_date), p: t.place ? ` (${t.place})` : '', w: t.asked_by ?? tx('your site team'), n: t.number, t: t.work, l: lines.map((l) => `- ${l.what}: ${lineText(l)}`).join('\n') });
  return (
    <SidePanel wide title={t.number} sub={project ? `${project.job_no} · ${project.name}` : undefined} close={close} actions={<Pill tone={tone}>{TICKET_STATUS[t.status]}</Pill>}>
      <div className="space-y-4">
        <blockquote className="whitespace-pre-line rounded-xl border-s-4 border-gold bg-surface-2/60 px-4 py-3 text-[14px]">{t.work}<footer className="mt-2 text-[12px] text-muted">{[fmtDay(t.work_date), t.place, t.asked_by && tx('asked by {n}', { n: t.asked_by }), t.crew, t.side === 'firm' && vendors.name(t.vendor_id)].filter(Boolean).join(' · ')}</footer></blockquote>

        {decide && toPass ? (
          <form action={priceTicket} className="card space-y-3 p-4">
            <p className="flex items-baseline justify-between text-[14px] font-semibold"><input type="hidden" name="id" value={t.id} />{tx('What it cost')}<span className="text-[12px] font-normal text-muted">{tx('Price of one unit, {c}', { c: t.currency })}</span></p>
            <ul className="divide-y divide-border/60">{lines.map((l) => { const h = hints.get(l.id); return <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_120px] items-center gap-3 py-2 text-[13px]"><span className="min-w-0"><span className="block truncate font-medium">{l.what}</span><span className="block text-[12px] text-muted">{LINE_KIND[l.kind]} · {lineText(l)}</span></span>
              <label><span className="sr-only">{tx('Price for one unit of {v0}', { v0: l.what })}</span><input name={`rate:${l.id}`} inputMode="decimal" defaultValue={amountInput(rate(l) ?? h?.rate ?? null, 6)} placeholder={l.kind === 'material' ? tx('per {u}', { u: l.unit }) : tx('per hour')} className="input text-end" />{rate(l) === null && h && <span className="block truncate text-end text-[11px] text-muted">{tx('last used on {n}', { n: h.number })}</span>}</label></li>; })}</ul>
            <div className="flex flex-wrap items-end justify-between gap-3">{t.side === 'client' ? <Field label={tx('Overhead and profit, %')}><input name="markup_pct" inputMode="decimal" defaultValue={amountInput(t.markup_pct, 6)} className="input !w-28 text-end" /></Field> : <span />}
              <p className="text-end text-[13px]">{priced ? <><span className="block text-muted">{tx('cost {a}', { a: `${fmtNum(cost)} ${t.currency}` })}</span>{t.side === 'client' && <b className="block text-[16px] font-semibold">{tx('to claim {a}', { a: `${fmtNum(cost * (1 + Number(t.markup_pct) / 100))} ${t.currency}` })}</b>}</> : <span className="text-muted">{tx('Every line needs a price.')}</span>}</p></div>
            <div className="grid grid-cols-1 gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
              <Field label={tx('Cost code')}><input name="wps_code" list="ticket-wps" className="input" placeholder={tx('Code of the work item')} /><datalist id="ticket-wps">{wps.map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist></Field>
              <Field label={tx('Add to')}><select name="event_id" defaultValue="" className="input"><option value="">{tx('a new change')}</option>{events.map((e) => <option key={e.id} value={e.id}>{e.number} · {e.title}</option>)}</select></Field></div>
            <div className="flex flex-wrap gap-2"><button name="pass" value="1" className="btn-gold">{tx('Make it a change')}</button><button className="btn-ghost">{tx('Save the prices')}</button></div>
          </form>)
          : <section className="card p-4"><p className="mb-1 text-[14px] font-semibold">{tx('Hours, machines and material')}</p><ul className="divide-y divide-border/60">{lines.map((l) => <li key={l.id} className="flex items-center justify-between gap-3 py-2 text-[13px]"><span className="min-w-0"><span className="block truncate font-medium">{l.what}</span><span className="block text-[12px] text-muted">{LINE_KIND[l.kind]} · {lineText(l)}</span></span>
              {rate(l) !== null && <span className="shrink-0 tabular-nums">{fmtNum(Number(l.total) * rate(l)!)} {t.currency}</span>}</li>)}</ul>
            {price && priced && lines.length > 0 && <p className="mt-2 border-t border-border/60 pt-2 text-end text-[13px]">{tx('cost {a}', { a: `${fmtNum(cost)} ${t.currency}` })}{t.side === 'client' && <> · <b className="font-semibold">{tx('to claim {a}', { a: `${fmtNum(cost * (1 + Number(t.markup_pct) / 100))} ${t.currency}` })}</b></>}</p>}</section>}

        {change && <p className="rounded-xl border border-ok/40 bg-ok/5 px-4 py-3 text-[13px]">{tx('Part of the change')} <Link href={t.side === 'client' ? `/app/contracts/claims/${change.id}` : `/app/cost/changes/${change.id}`} className="font-medium text-gold hover:underline">{change.number} · {change.title}</Link></p>}

        {waiting && create && <section className="card ink space-y-3 p-4">
          <p className="text-[15px] font-semibold">{t.status === 'refused' ? tx('If they sign after all') : t.side === 'firm' ? tx('Hand the screen to the site chief') : tx('Hand the screen to the client\'s person')}</p>
          <form action={signTicket} className="space-y-3"><input type="hidden" name="id" value={t.id} /><SignPad />
            <datalist id="ticket-signers">{signers.map(([n]) => <option key={n} value={n} />)}</datalist>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><input name="signer" required maxLength={160} list="ticket-signers" aria-label={tx('Name of the person who signs')} placeholder={tx('Name of the person who signs')} className="input" /><input name="signer_role" maxLength={120} defaultValue={signers[0]?.[1] ?? ''} aria-label={tx('Duty')} placeholder={tx('Duty')} className="input" /></div>
            <div className="flex flex-wrap gap-2"><button className="btn-gold">{tx('Save the signature')}</button><button name="how" value="paper" className="btn-ghost">{tx('It was signed on paper')}</button><Link href={`/app/site/extra/print?id=${t.id}`} className="btn-ghost">{tx('Print it for signature')}</Link></div></form>
        </section>}
        {t.status === 'open' && create && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('They will not sign')}</summary>
          <form action={closeTicket} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="id" value={t.id} /><input type="hidden" name="to" value="refused" /><input name="reason" required maxLength={1000} aria-label={tx('What they say, in one sentence')} placeholder={tx('What they say, in one sentence')} className="input min-w-0 flex-1" /><button className="btn-ghost">{tx('Note it')}</button></form></details>}
        {t.status === 'refused' && <section className="rounded-xl border border-danger/40 bg-danger/5 p-4"><p className="text-[14px] font-semibold">{tx('Send it in writing today')}</p><p className="mt-1 text-[13px]">“{t.reason}”</p><p className="mt-1 text-[12px] text-muted">{tx('A refusal does not end the claim; silence does. The text below lists the work, the hours and the day.')}</p><div className="mt-3"><CopyText text={letter} label={tx('Copy the text')} /></div></section>}

        <Props rows={[
          ...(t.signed_at ? [[tx('Signed by'), <span key="s">{t.signer}{t.signer_role ? ` · ${t.signer_role}` : ''}<span className="block text-[12px] text-muted">{fmtDay(t.signed_at)} {fmtTime(t.signed_at)} · {t.signed_how === 'paper' ? tx('on paper') : tx('on the screen')}</span>{drawn && <svg viewBox="0 0 320 120" className="mt-1 h-[60px] w-[160px]" role="img" aria-label={tx('Signature')}><path d={drawn} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}</span>] as [React.ReactNode, React.ReactNode]] : []),
          ...(instruction ? [[tx('Verbal instruction'), <Link key="i" href={`/app/contracts/instructions?id=${instruction.id}`} className="text-gold hover:underline">{instruction.number}</Link>] as [React.ReactNode, React.ReactNode]] : []),
          ...(t.status === 'dropped' ? [[tx('Reason'), t.reason] as [React.ReactNode, React.ReactNode]] : []),
          [tx('Written down by'), people.name(t.created_by)],
        ]} />
        <div className="card p-4"><p className="mb-2 text-[13px] font-semibold">{tx('Photos and the signed paper')}</p><Files supabase={s} type="st_ticket" id={t.id} back="/app/site/extra" can={create} /></div>

        {t.status === 'open' && create && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('Correct the ticket')}</summary><div className="mt-3"><TicketForm projects={projects} vendors={vendors.list} crews={crews} today={today} t={t} lines={lines.map((l) => ({ kind: l.kind, what: l.what, people: numberInput(l.people), qty: decimalInput(l.qty), unit: l.unit }))} /></div>
          <form action={deleteTicket} className="mt-3"><input type="hidden" name="id" value={t.id} /><ConfirmButton className="btn-danger" title={tx('Delete this ticket?')} message={tx('Nobody has signed it. It cannot be brought back.')}>{tx('Delete')}</ConfirmButton></form></details>}
        {toPass && rights.has('saha.tickets.decide') && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('We will not claim it')}</summary><form action={closeTicket} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="id" value={t.id} /><input type="hidden" name="to" value="dropped" /><input name="reason" required maxLength={1000} aria-label={tx('Reason')} placeholder={tx('Reason, e.g. agreed with the client as goodwill')} className="input min-w-0 flex-1" /><button className="btn-ghost">{tx('Close it')}</button></form></details>}
      </div>
    </SidePanel>
  );
}
