import Link from 'next/link';
import { redirect } from 'next/navigation';
import DateField from '@/components/DateField';
import Reminders from '@/components/Reminders';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Select, SidePanel } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum, pctText, amountInput } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { saveTender } from './actions';
import { tx, L } from '@/lib/tx';

const STAGES: [string, string][] = L([['lead', 'Lead'], ['preparing', 'Preparing bid'], ['submitted', 'Bid submitted'], ['won', 'Won'], ['lost', 'Lost']]);

/** Tenders and opportunities: board by stage. Totals are shown separately per currency, no conversion. */
export default async function Tenders(props: { searchParams: Promise<{ id?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  // Companies with the tender module keep their tenders there (0141); this simple board stays for the others.
  const { data: tender } = await supabase.from('org_modules').select('enabled').eq('module', 'tender').limit(1).maybeSingle();
  if (tender?.enabled) redirect(!searchParams.id ? '/app/tender' : searchParams.id === 'yeni' ? '/app/tender?new=1' : `/app/tender/${searchParams.id}`);
  const [{ data }, { data: sees }] = await Promise.all([
    supabase.from('crm_tenders').select('*').order('due_date', { nullsFirst: false }).limit(500),
    supabase.rpc('can_see_price'),
  ]);
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (data ?? []).filter((t) => !q || `${t.title} ${t.client}`.toLocaleLowerCase('tr-TR').includes(q));
  const sel: any = searchParams.id === 'yeni' ? {} : (data ?? []).find((t) => t.id === searchParams.id);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const sums = (xs: any[]) => Object.entries(xs.reduce((a, t) => { if (t.amount !== null) a[t.currency] = (a[t.currency] ?? 0) + Number(t.amount); return a; }, {} as Record<string, number>));

  return (
    <div>
      <PageHead title={tx('Tenders and opportunities')} kicker={tx('Cost & Finance')}>
        <Link href="/app/cost/opportunities?id=yeni" scroll={false} className="btn-gold">{tx('+ New opportunity')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex gap-2"><input name="q" defaultValue={searchParams.q} placeholder={tx('Search job name or client')} className="input max-w-xs" /><button className="btn-ghost">{tx('Search')}</button></form>
        {sees === false && <Empty title={tx('This page requires price permission')} text={tx('Because it contains bid amounts, it is closed to those without the “See prices and amounts” permission.')} />}
        {sees !== false && (
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
            {STAGES.map(([k, label]) => { const xs = list.filter((t) => t.stage === k); return (
              <section key={k} className="rounded-xl border border-border bg-surface p-2">
                <p className="flex justify-between px-1 text-[13px] font-semibold">{label}<span className="num text-muted">{xs.length}</span></p>
                <p className="min-h-[18px] px-1 text-[11px] text-muted">{sums(xs).map(([c, v]) => `${fmtNum(v as number)} ${c}`).join(' · ')}</p>
                <div className="mt-2 grid gap-2">
                  {xs.map((t) => { const late = t.due_date && t.due_date < today && (k === 'lead' || k === 'preparing'); return (
                    <Link key={t.id} href={`/app/cost/opportunities?id=${t.id}`} scroll={false} className="rounded-lg border border-border p-2 hover:border-gold">
                      <span className="block text-[13px] font-medium">{t.title}</span>
                      <span className="block text-[12px] text-muted">{t.client}</span>
                      <span className="mt-1 flex justify-between text-[12px]"><span className="num">{t.amount === null ? '—' : `${fmtNum(t.amount)} ${t.currency}`}</span>{k !== 'won' && k !== 'lost' && <span className="text-muted">{pctText(t.probability)}</span>}</span>
                      {t.due_date && <span className={`block text-[11px] ${late ? 'text-danger' : 'text-muted'}`}>{tx('Bid deadline: {due_date}', { due_date: fmtDate(t.due_date) })}</span>}
                    </Link>); })}
                </div>
              </section>); })}
          </div>)}
      </div>

      {sel && sees !== false && (
        <SidePanel title={sel.id ? sel.title : tx('New opportunity')} close="/app/cost/opportunities">
          <form action={saveTender} className="grid gap-3 sm:grid-cols-2" key={sel.id ?? 'yeni'}>
            {sel.id && <input type="hidden" name="id" value={sel.id} />}
            <Field label={tx('Job name')} wide required><input name="title" defaultValue={sel.title} required className="input" /></Field>
            <Field label={tx('Client')} required><input name="client" defaultValue={sel.client} required className="input" /></Field>
            <Field label={tx('Contact person')}><input name="contact" defaultValue={sel.contact ?? ''} className="input" /></Field>
            <Field label={tx('Stage')}><Select name="stage" defaultValue={sel.stage ?? 'lead'} className="input">{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label={tx('Bid due date')}><DateField name="due_date" defaultValue={sel.due_date ?? ''} /></Field>
            <Field label={tx('Bid amount')}><input name="amount" inputMode="decimal" defaultValue={amountInput(sel.amount, 6)} className="input" /></Field>
            <Field label={tx('Currency')}><Select name="currency" defaultValue={sel.currency ?? 'TRY'} className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></Select></Field>
            <Field label={tx('Win probability (%)')}><input name="probability" inputMode="numeric" defaultValue={numberInput(sel.probability ?? 50)} className="input" /></Field>
            <Field label={tx('Reason if lost')}><input name="lost_reason" defaultValue={sel.lost_reason ?? ''} className="input" /></Field>
            <Field label={tx('Note')} wide><textarea name="note" defaultValue={sel.note ?? ''} rows={3} className="input" /></Field>
            <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
          </form>
          {sel.id && <div className="mt-4"><Reminders type="tender" id={sel.id} /></div>}
        </SidePanel>)}
    </div>
  );
}
