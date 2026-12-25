'use client';
// The day on site from the phone (0147): what a crew finished, an extra-work ticket signed on the spot, a talk before work.
import { useMemo } from 'react';
import SignPad from '@/components/SignPad';
import TicketLines, { clean, type LineDraft } from '@/components/TicketLines';
import { fmtNum } from '@/lib/format';
import { amountOf as num, unreadable } from '@/lib/number';
import { tx, uiLang } from '@/lib/tx';
import { Choose, Chips, F, INPUT, Step, type Part, type Start } from './parts';

type Out = { crew: string; out: { job: string; qty: string | number }[] };
/** Only crews with a quantity are sent. */
export const outRows = (list?: Out[]) => (list ?? []).map((c) => ({ crew: c.crew, out: c.out.map((o) => ({ job: o.job, qty: num(o.qty) })).filter((o) => o.qty > 0) })).filter((c) => c.out.length);

/** How much this crew finished today, job by job. The office compares it with the hours. */
export function Output({ d, set, start, crew }: Part & { crew: string }) {
  const jobs = (start.more?.jobs ?? []).filter((j) => j.p === d.project && j.crew === crew), list: Out[] = d.out ?? [], mine = list.find((c) => c.crew === crew)?.out ?? [];
  if (!jobs.length) return null;
  const change = (job: string, qty: string) => set({ out: [...list.filter((c) => c.crew !== crew), { crew, out: [...mine.filter((o) => o.job !== job), { job, qty }] }] });
  return (
    <ul className="mt-2 space-y-2 border-t border-border pt-2">{jobs.map((j) => (
      <li key={j.id}><label className="flex items-center justify-between gap-3 text-[14px]"><span className="min-w-0 text-muted">{tx('{v0} finished', { v0: j.name })}</span>
        <span className="flex shrink-0 items-center gap-2"><input inputMode="decimal" value={String(mine.find((o) => o.job === j.id)?.qty ?? '')} onChange={(e) => change(j.id, e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0" className="input !min-h-[44px] !w-24 text-end !text-[16px] tabular-nums" /><span className="w-9 text-muted">{j.unit}</span></span></label></li>))}</ul>
  );
}

const lines = (d: Record<string, any>) => clean((d.draft ?? []) as LineDraft[]);
/** [what is missing, title] */
export function checkTicket(d: Record<string, any>): [string, string] {
  const miss = !d.project ? tx('Choose the site.') : d.side === 'firm' && !d.vendor ? tx('Choose the firm that did the work.') : !String(d.text ?? '').trim() ? tx('Write the work that was done.') : !lines(d).length ? tx('Write at least one line with hours or an amount.')
    : d.signature && !String(d.signer ?? '').trim() ? tx('Write the name of the person who signs.') : !d.signature && String(d.signer ?? '').trim() ? tx('There is a name but no signature. Let them sign or clear the name.') : '';
  return [miss, String(d.text ?? '').split('\n')[0]];
}
/** Work outside the contract: who asked, what was done, the hours and the signature, while everybody is still there. */
export function TicketForm({ d, set, start }: Part) {
  const more = start.more, crews = (more?.crews ?? []).filter((c) => c.p === d.project), firms = (more?.firms ?? []).filter((f) => f.p === d.project), firm = d.side === 'firm', known = (more?.signers ?? []).filter((s) => s.p === d.project).slice(0, 4);
  const people = useMemo(() => crews.map((c) => c.crew), [d.project]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Choose label={tx('Which site?')} value={d.project} rows={start.projects} onChange={(v) => set({ project: v, crew: undefined, vendor: undefined })} />
      <Chips label={tx('Who pays for it?')} value={d.side ?? 'client'} rows={[['client', tx('The client pays us')], ['firm', tx('We pay a subcontractor')]]} onChange={(v) => set({ side: v })} />
      {firm ? <Choose label={tx('Which firm did it?')} value={d.vendor} rows={firms} onChange={(v) => set({ vendor: v })} />
        : crews.length > 0 && <F label={tx('Which crew did it?')}><select value={d.crew ?? ''} onChange={(e) => set({ crew: e.target.value || undefined })} className={INPUT}><option value="">{tx('Several crews')}</option>{crews.map((c) => <option key={c.crew} value={c.crew}>{c.crew}</option>)}</select></F>}
      <F label={tx('What was done')}><textarea rows={3} value={d.text ?? ''} onChange={(e) => set({ text: e.target.value })} className={INPUT} placeholder={tx('e.g. Opened the wall again for the changed pipe route')} /></F>
      <div className="grid grid-cols-2 gap-3"><F label={tx('Site location')}><input value={d.place ?? ''} onChange={(e) => set({ place: e.target.value })} className={INPUT} /></F><F label={tx('Who asked for it')}><input value={d.asked_by ?? ''} onChange={(e) => set({ asked_by: e.target.value })} className={INPUT} /></F></div>
      <section className="space-y-2"><h2 className="text-[13px] font-medium">{tx('People, machines and material')}</h2><TicketLines big start={d.draft} people={people} onChange={(rows) => set({ draft: rows, lines: clean(rows) })} /></section>
      <section className="card space-y-3 p-4">
        <h2 className="text-[15px] font-semibold">{firm ? tx('Our site chief signs') : tx('The client\'s person signs')}<span className="block text-[13px] font-normal text-muted">{tx('No prices here, only hours and amounts. It can also be signed later, but best today.')}</span></h2>
        {known.length > 0 && !d.signer && <div className="flex flex-wrap gap-2">{known.map((s) => <button key={s.name} type="button" className="btn-ghost relief-sm min-h-[44px]" onClick={() => set({ signer: s.name, signer_role: s.role ?? undefined })}>{s.name}</button>)}</div>}
        <div className="grid grid-cols-2 gap-3"><F label={tx('Name and surname')}><input value={d.signer ?? ''} onChange={(e) => set({ signer: e.target.value })} className={INPUT} /></F><F label={tx('Duty')}><input value={d.signer_role ?? ''} onChange={(e) => set({ signer_role: e.target.value })} className={INPUT} /></F></div>
        <SignPad value={d.signature ?? ''} onChange={(v) => set({ signature: v || undefined })} />
      </section>
    </>
  );
}

const topicOf = (d: Record<string, any>, start: Start) => start.more?.topics.find((t) => t.id === d.topic), name = (t: { tr: string; en: string }) => (uiLang() === 'en' ? t.en : t.tr);
export function checkTalk(d: Record<string, any>, start: Start): [string, string] {
  const t = topicOf(d, start), text = String(d.text ?? '').trim();
  return [!d.project ? tx('Choose the site.') : !t && !text ? tx('Choose a topic or write one.') : unreadable(d.people) || (!num(d.people) ? tx('Enter how many people were there.') : ''), t ? name(t) : text.split('\n')[0]];
}
/** Ten minutes before work: the topic that fits today, its points in large letters, and who was there. */
export function TalkForm({ d, set, start }: Part) {
  const more = start.more, crews = (more?.crews ?? []).filter((c) => c.p === d.project), all = crews.reduce((a, c) => a + c.n, 0), best = (more?.advice ?? []).filter((a) => a.p === d.project).map((a) => more!.topics.find((t) => t.id === a.t)).filter((t) => !!t), cur = topicOf(d, start);
  return (
    <>
      <Choose label={tx('Which site?')} value={d.project} rows={start.projects} onChange={(v) => set({ project: v, crew: undefined, people: String((more?.crews ?? []).filter((c) => c.p === v).reduce((a, c) => a + c.n, 0) || '') })} />
      {!cur && best.length > 0 && <section className="space-y-2"><h2 className="text-[13px] font-medium">{tx('It fits today')} <span className="font-normal text-muted">{tx('(open permits, recent incidents, weather)')}</span></h2>
        {best.map((t) => <button key={t!.id} type="button" onClick={() => set({ topic: t!.id })} className="btn-ghost relief-sm min-h-[52px] w-full !justify-start text-start text-[15px]">{name(t!)}</button>)}</section>}
      <F label={cur ? tx('Topic') : tx('or another topic')}><select value={d.topic ?? ''} onChange={(e) => set({ topic: e.target.value || undefined })} className={INPUT}><option value="">{tx('Written below')}</option>{(more?.topics ?? []).map((t) => <option key={t.id} value={t.id}>{name(t)}</option>)}</select></F>
      {cur && <ol className="card list-decimal space-y-2 py-4 pe-4 ps-9 text-[17px] leading-snug">{(uiLang() === 'en' ? cur.pen : cur.ptr).split('\n').filter((p) => p.trim()).map((p) => <li key={p}>{p}</li>)}</ol>}
      <F label={cur ? tx('What people asked or reported') : tx('What was it about')}><textarea rows={2} value={d.text ?? ''} onChange={(e) => set({ text: e.target.value })} className={INPUT} /></F>
      <F label={tx('Who listened')}><select value={d.crew ?? ''} onChange={(e) => { const c = crews.find((x) => x.crew === e.target.value); set({ crew: c?.crew, people: String(c ? c.n : all || '') }); }} className={INPUT}><option value="">{all ? tx('Everybody on site ({n})', { n: fmtNum(all, 0) }) : tx('Everybody on site')}</option>{crews.map((c) => <option key={c.crew} value={c.crew}>{c.crew} ({c.n})</option>)}</select></F>
      <div className="card flex items-center justify-between gap-2 px-4 py-2.5"><b className="text-[15px] font-semibold">{tx('How many people')}</b><Step name={tx('How many people')} value={d.people} onChange={(v) => set({ people: v })} /></div>
      <F label={tx('Who led it (empty: you)')}><input value={d.led_by ?? ''} onChange={(e) => set({ led_by: e.target.value })} className={INPUT} /></F>
    </>
  );
}
