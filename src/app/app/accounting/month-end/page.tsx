import Link from 'next/link';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import { Empty, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, dbMessage } from '@/lib/accounting';
import { fmtDateTime } from '@/lib/format';
import { checks, HARD, pickPeriod } from '@/lib/month-end';
import { todayIst } from '@/lib/supply-chain-server';
import { tx, uiLocale } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { AccNav, NoAccess } from '../nav';
import { setPeriod } from '../actions';
import { markStep, saveStep } from './actions';

/** What is still missing before the month is closed: counted by the system, plus the company's own steps. */
export default async function Page({ searchParams: sp }: { searchParams: { d?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageTitle title={tx('Month end')} /><NoAccess /></div>;
  const { data: periods, error } = await supabase.from('acc_periods').select('id, start_date, end_date, status, closed_at').order('start_date');
  if (error) throw new Error(error.message);
  const p = pickPeriod(periods ?? [], todayIst(), sp.d);
  if (!p) return <div><PageTitle title={tx('Month end')} /><AccNav at="/app/accounting/month-end" /><Empty title={tx('No fiscal year')} text={tx('Open a fiscal year on the Periods page first.')} /></div>;
  const [found, steps, marks, { data: canMark }] = await Promise.all([
    supabase.rpc('acc_month_end', { p_period: p.id }), supabase.from('acc_close_steps').select('id, title').eq('is_active', true).order('sort'),
    supabase.from('acc_close_marks').select('step_id, done_at, done_by').eq('period_id', p.id), supabase.rpc('has_perm', { p_org: P.org, p_key: 'acc.month_end.manage' }),
  ]);
  const err = found.error ?? steps.error ?? marks.error;
  if (err) throw new Error(dbMessage(err));
  const { data: people } = marks.data?.length ? await supabase.from('profiles').select('id, first_name, last_name').in('id', marks.data.map((m) => m.done_by).filter(Boolean)) : { data: [] };
  const who = (id: string | null) => { const x = (people ?? []).find((y) => y.id === id); return [x?.first_name, x?.last_name].filter(Boolean).join(' '); };
  const rows = checks((found.data ?? {}) as Record<string, number>), open = rows.filter((r) => r.n > 0).sort((a, b) => Number(HARD.includes(b.key)) - Number(HARD.includes(a.key))), clear = rows.filter((r) => !r.n);
  const mark = new Map(((marks.data ?? []) as any[]).map((m) => [m.step_id as string, m])), left = (steps.data ?? []).filter((s) => !mark.has(s.id)).length;
  const i = periods!.findIndex((x) => x.id === p.id), prev = periods![i - 1], next = periods![i + 1], closed = p.status === 'closed';
  const month = new Date(`${p.start_date}T12:00:00Z`).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
  const go = (x: typeof p | undefined, icon: JSX.Element, label: string) => (x ? <Link href={`?d=${x.id}`} aria-label={label} className="btn-ghost !px-2.5">{icon}</Link> : null);

  return (
    <div>
      <PageTitle title={tx('Month end')} sub={tx('What is still missing before you close the month. You decide when to close; nothing here is blocked.')}>
        {go(prev, <ChevronLeft size={16} />, tx('Previous month'))}<b className="min-w-[110px] text-center text-[15px]">{month}</b>{go(next, <ChevronRight size={16} />, tx('Next month'))}
        {!closed && P.close && <form action={setPeriod}><input type="hidden" name="table" value="period" /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="closed" />
          <ConfirmButton className="btn-gold" title={tx('Close {m}?', { m: month })} confirmLabel={tx('Close the month')} message={open.length || left ? tx('{n} items are still open. After closing, records dated in this month cannot be added or changed. Reopening needs a separate permission and a reason.', { n: open.length + left }) : tx('Nothing is open. After closing, records dated in this month cannot be added or changed.')}>{tx('Close the month')}</ConfirmButton></form>}
      </PageTitle>
      <AccNav at="/app/accounting/month-end" />
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label={tx('State')} value={closed ? tx('Closed') : tx('Open')} sub={closed && p.closed_at ? fmtDateTime(p.closed_at) : undefined} tone={closed ? 'ok' : undefined} />
          <Stat label={tx('Checks with something open')} value={`${open.length} / ${rows.length}`} tone={open.some((r) => HARD.includes(r.key)) ? 'danger' : open.length ? 'warn' : 'ok'} />
          <Stat label={tx('Own steps left')} value={`${left} / ${(steps.data ?? []).length}`} tone={left ? 'warn' : 'ok'} />
        </StatGrid>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Section title={tx('Found by the system')} pad={false}>
            {open.length ? <ul className="divide-y divide-border">{open.map((r) => (
              <li key={r.key}><Link href={r.href} className="flex items-center gap-4 px-4 py-3 hover:bg-surface-2"><b className={`num w-12 shrink-0 text-end text-[17px] ${HARD.includes(r.key) ? 'text-danger' : 'text-warn'}`}>{r.n}</b><span className="min-w-0 flex-1"><span className="block text-[14px]">{r.label}</span><span className="block text-[12px] text-muted">{r.why}</span></span><ChevronRight aria-hidden size={16} className="shrink-0 text-muted" /></Link></li>))}</ul>
              : <Empty compact title={tx('Nothing is open for this month')} />}
            {clear.length > 0 && <div className="border-t border-border px-4 py-3"><p className="mb-1.5 text-[12px] text-muted">{tx('Checked, none found')}</p><ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">{clear.map((r) => <li key={r.key} className="inline-flex items-center gap-1"><Check aria-hidden size={13} className="text-ok" />{r.label}</li>)}</ul></div>}
          </Section>
          <Section title={tx('Own steps of the company')} sub={tx('The same list comes back every month')}>
            <ul className="space-y-1.5 text-[13px]">{(steps.data ?? []).map((s) => { const m = mark.get(s.id); return (
              <li key={s.id} className="flex items-center gap-2">
                <form action={markStep} className="min-w-0 flex-1"><input type="hidden" name="step_id" value={s.id} /><input type="hidden" name="period_id" value={p.id} />{m && <input type="hidden" name="done" value="1" />}
                  <button disabled={!canMark} aria-pressed={!!m} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start hover:bg-surface-2"><span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${m ? 'border-ok bg-ok text-white' : 'border-border'}`}>{m && <Check size={13} />}</span><span className="min-w-0"><span className={`block ${m ? 'text-muted' : ''}`}>{s.title}</span>{m && <span className="block text-[11px] text-muted">{[who(m.done_by), fmtDateTime(m.done_at)].filter(Boolean).join(' · ')}</span>}</span></button></form>
                {canMark && <form action={saveStep}><input type="hidden" name="id" value={s.id} /><button className="text-[12px] text-muted hover:text-danger" aria-label={tx('Take {s} off the list', { s: s.title })}>{tx('Remove')}</button></form>}
              </li>); })}</ul>
            {!(steps.data ?? []).length && <p className="text-[13px] text-muted">{tx('Add the things only you know: count the cash, get the bank statement, send the VAT return.')}</p>}
            {canMark && <form action={saveStep} className="mt-3 flex gap-2"><input name="title" required maxLength={200} placeholder={tx('New step')} aria-label={tx('New step')} className="input" /><button className="btn-ghost">{tx('Add')}</button></form>}
          </Section>
        </div>
        {closed && <Pill tone="ok">{tx('This month is closed; the counts are shown for information.')}</Pill>}
      </div>
    </div>
  );
}
