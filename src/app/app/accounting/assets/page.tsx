import Link from 'next/link';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Empty, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs, MoreFields, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, dbMessage } from '@/lib/accounting';
import { fmtDay, fmtNum, fmtMoney } from '@/lib/format';
import { pickPeriod } from '@/lib/month-end';
import { numberInput } from '@/lib/number';
import { todayIst } from '@/lib/day';
import { tx, uiLocale } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { NoAccess } from '../nav';
import { fromEquipment, removeAsset, runDepreciation, saveAsset, undoDepreciation } from './actions';

/** Fixed asset cards, their book value, and the depreciation of the month. */
export default async function Page(props: { searchParams: Promise<{ id?: string; d?: string; show?: string; q?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  const { data: can } = await supabase.rpc('has_perm', { p_org: P.org, p_key: 'acc.assets.manage' });
  if (!P.view && !can) return <div><PageTitle title={tx('Fixed assets')} /><NoAccess /></div>;
  const [assets, periods, runs, accounts, projects, machines] = await Promise.all([
    supabase.from('v_acc_fixed_assets').select('*').order('number').limit(2000), supabase.from('acc_periods').select('id, start_date, end_date, status').order('start_date'),
    supabase.from('acc_depreciation_runs').select('id, period_id, total, journal_id, created_at').is('undone_at', null).limit(400), supabase.from('acc_accounts').select('id, code, name').eq('is_active', true).eq('is_postable', true).order('code').limit(2000),
    supabase.from('projects').select('id, job_no, name').order('job_no').limit(500), supabase.from('eq_assets').select('id').eq('ownership', 'OWN').gt('purchase_cost', 0).not('purchase_date', 'is', null).limit(5000),
  ]);
  for (const r of [assets, periods, runs]) if (r.error) throw new Error(dbMessage(r.error));
  const list = (assets.data ?? []) as any[], today = todayIst(), p = pickPeriod(periods.data ?? [], today, sp.d), run = (runs.data ?? []).find((r) => r.period_id === p?.id);
  // A booked month shows what was booked for each card; an open one what would be booked.
  const { data: due } = run ? await supabase.from('acc_depreciation_lines').select('asset_id, due:amount').eq('run_id', run.id) : p ? await supabase.rpc('acc_depreciation_preview', { p_period: p.id }) : { data: [] };
  const dueOf = new Map(((due ?? []) as any[]).map((d) => [d.asset_id as string, Number(d.due)])), dueSum = Array.from(dueOf.values()).reduce((a, b) => a + b, 0);
  const start = new Map((periods.data ?? []).map((x) => [x.id, x.start_date])), last = [...(runs.data ?? [])].sort((a, b) => (start.get(b.period_id) ?? '').localeCompare(start.get(a.period_id) ?? ''));
  const month = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
  const without = (machines.data ?? []).filter((m) => !list.some((a) => a.eq_asset_id === m.id)).length, sum = (k: string) => list.filter((a) => !a.disposed_on).reduce((s, a) => s + Number(a[k]), 0);
  const cur = sp.id && sp.id !== 'new' ? list.find((a) => a.id === sp.id) : null, group = (from: string[]) => (accounts.data ?? []).filter((a) => from.some((x) => a.code.startsWith(x)) && !/^(257|268)/.test(a.code));
  const N = (v: number) => fmtMoney(v);
  const accName = new Map((accounts.data ?? []).map((a) => [a.code, a.name]));   // in the language of the screen
  // The list opens with what still loses value; a machine that is written off or gone is one click away.
  const kind = (a: any) => (a.disposed_on ? 'gone' : Number(a.book_value) > 0 ? '' : 'worn'), show = sp.show ?? '', q = (sp.q ?? '').trim(), low = (s: string) => s.toLocaleLowerCase('tr');
  const found = q ? list.filter((a) => low(`${a.number} ${a.name}`).includes(low(q))) : list, rows = found.filter((a) => show === 'all' || kind(a) === show), n = (k: string) => found.filter((a) => kind(a) === k).length;
  const at = (x: Record<string, string>) => { const u = new URLSearchParams(Object.entries({ d: sp.d ?? '', show, q, ...x }).filter(([, v]) => v)); return `/app/accounting/assets${u.size ? `?${u}` : ''}`; };

  return (
    <div>
      <PageTitle title={tx('Fixed assets')} sub={tx('Machines, vehicles and fixtures with their cost, depreciation and book value, in TRY.')}>{can && <Link href={at({ id: 'new' })} scroll={false} className="btn-gold">{tx('New card')}</Link>}</PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={4}>
          <Stat label={tx('Cards')} value={list.length} /><Stat label={tx('Cost')} value={fmtNum(sum('cost'), 0)} sub="TRY" /><Stat label={tx('Depreciation so far')} value={fmtNum(sum('accumulated'), 0)} sub="TRY" /><Stat label={tx('Net book value')} value={fmtNum(sum('book_value'), 0)} sub="TRY" />
        </StatGrid>

        <div className="grid items-start gap-5 xl:grid-cols-2">
          <Section title={p ? tx('Depreciation of {m}', { m: month(p.start_date) }) : tx('Depreciation')} sub={tx('Straight line: the cost is spread evenly over the useful life')}>
            {!p ? <p className="text-[13px] text-muted">{tx('Open a fiscal year on the Periods page first.')}</p> : <>
              <form className="mb-3 flex items-end gap-2"><label className="text-[12px] text-muted">{tx('Month')}<select name="d" defaultValue={p.id} className="input mt-1">{[...(periods.data ?? [])].filter((x) => x.start_date <= today).reverse().map((x) => <option key={x.id} value={x.id}>{month(x.start_date)}</option>)}</select></label><button className="btn-ghost">{tx('Show')}</button></form>
              {run ? <div className="flex flex-wrap items-center gap-3 text-[13px]"><Pill tone="ok">{tx('In the ledger')}</Pill><b className="num">{N(Number(run.total))} TRY</b>{run.journal_id && <Link href={`/app/accounting/entries/${run.journal_id}`} className="text-gold hover:underline">{tx('Journal entry')}</Link>}
                {can && p.status === 'open' && last[0]?.id === run.id && <form action={undoDepreciation}><input type="hidden" name="run" value={run.id} /><ConfirmButton className="btn-ghost" title={tx('Take the depreciation of {m} back?', { m: month(p.start_date) })} confirmLabel={tx('Undo')} message={tx('A reversing entry is written; you can book it again afterwards.')}>{tx('Undo')}</ConfirmButton></form>}</div>
                : dueSum > 0 ? <div className="flex flex-wrap items-center gap-3 text-[13px]"><span>{tx('{n} assets', { n: dueOf.size })} · <b className="num">{N(dueSum)} TRY</b></span>
                  {can && p.status === 'open' && <form action={runDepreciation}><input type="hidden" name="period" value={p.id} /><button className="btn-gold">{tx('Book the depreciation')}</button></form>}{p.status !== 'open' && <Pill>{tx('The month is closed')}</Pill>}
                  <p className="w-full text-[12px] text-muted">{tx('Months that were skipped are added to this one. One journal entry is written: expense against accumulated depreciation.')}</p></div>
                  : <p className="text-[13px] text-muted">{tx('There is nothing to depreciate this month.')}</p>}
              {last.length > 0 && <ul className="mt-4 divide-y divide-border border-t border-border text-[13px]">{last.slice(0, 6).map((r) => <li key={r.id} className="flex justify-between py-1.5"><Link href={`?d=${r.period_id}`} className="hover:text-gold">{month(start.get(r.period_id) ?? today)}</Link><span className="num">{N(Number(r.total))} TRY</span></li>)}</ul>}
            </>}
          </Section>
          {can && without > 0 && <Section title={tx('Machines without a card')} sub={tx('{n} own machines have a purchase cost but no fixed asset card', { n: without })}>
            <form action={fromEquipment} className="grid grid-cols-2 gap-2">
              <label className="text-[12px] text-muted">{tx('First month to book')}<DateField name="first" defaultValue={`${today.slice(0, 7)}-01`} className="input mt-1" /></label>
              <label className="text-[12px] text-muted">{tx('Useful life (years)')}<input name="life_years" defaultValue="5" inputMode="decimal" required className="input mt-1 text-end" /></label>
              <p className="col-span-2 text-[12px] text-muted">{tx('The cost is converted with the rate of the purchase date. Depreciation before the first month is taken as already booked, so nothing old is written. You can correct each card afterwards.')}</p>
              <ConfirmButton className="btn-ghost col-span-2" title={tx('Make {n} cards?', { n: without })} confirmLabel={tx('Make the cards')} message={tx('No journal entry is written. Cards without depreciation can be deleted one by one.')}>{tx('Make the cards')}</ConfirmButton>
            </form></Section>}
        </div>

        {list.length > 0 && <div className="flex flex-wrap items-end justify-between gap-3">
          <StatusTabs cur={show} href={(k) => at({ show: k })} tabs={[{ k: '', l: tx('Still losing value'), n: n('') }, { k: 'worn', l: tx('Fully depreciated'), n: n('worn') }, { k: 'gone', l: tx('Sold or scrapped'), n: n('gone') }, { k: 'all', l: tx('All'), n: found.length }]} />
          <form data-nodraft className="flex gap-2">{sp.d && <input type="hidden" name="d" value={sp.d} />}{show && <input type="hidden" name="show" value={show} />}<input name="q" defaultValue={q} placeholder={tx('Number or name')} aria-label={tx('Search')} className="input !w-56" /><button className="btn-ghost">{tx('Search')}</button></form>
        </div>}
        <section className="card overflow-x-auto">
          {rows.length ? <table className="tbl min-w-full">
            <thead><tr><th>{tx('No.')}</th><th>{tx('Fixed asset')}</th><th>{tx('Ledger account')}</th><th>{tx('Purchased')}</th><th className="text-end">{tx('Life (years)')}</th><th className="text-end">{tx('Cost')}</th><th className="text-end">{tx('Depreciation so far')}</th><th className="text-end">{tx('Net book value')}</th><th className="text-end">{p ? month(p.start_date) : tx('This month')}</th></tr></thead>
            <tbody>{rows.map((a) => <tr key={a.id}><td className="whitespace-nowrap"><Link href={at({ id: a.id })} scroll={false} className="code text-gold hover:underline">{a.number}</Link></td><td className="min-w-[180px]">{a.name}{a.disposed_on && <span className="ms-2"><Pill>{tx('Left on {d}', { d: fmtDay(a.disposed_on) })}</Pill></span>}</td><td className="whitespace-nowrap text-[12px]">{a.account_code} {accName.get(a.account_code) ?? a.account_name}</td><td className="whitespace-nowrap">{fmtDay(a.acquired_on)}</td><td className="num">{fmtNum(a.life_months / 12, 1)}</td><td className="num">{fmtNum(Number(a.cost), 0)}</td><td className="num">{fmtNum(Number(a.accumulated), 0)}</td><td className="num font-semibold">{fmtNum(Number(a.book_value), 0)}</td><td className="num">{dueOf.has(a.id) ? fmtNum(dueOf.get(a.id)!, 0) : '—'}</td></tr>)}</tbody>
          </table> : list.length ? <Empty title={tx('No records match the filter')} /> : <Empty title={tx('No fixed asset card yet')} text={tx('Open a card for each machine, vehicle or fixture you depreciate.')} />}
        </section>
      </div>

      {can && (cur || sp.id === 'new') && (
        <SidePanel title={cur ? `${cur.number} · ${cur.name}` : tx('New card')} close={at({})}>
          <form action={saveAsset} className="grid grid-cols-2 gap-3 text-[12px] text-muted">
            {cur && <input type="hidden" name="id" value={cur.id} />}
            <label className="col-span-2">{tx('Fixed asset')} *<input name="name" required maxLength={200} defaultValue={cur?.name} className="input mt-1" /></label>
            <label>{tx('Ledger account')} *<Select name="account_id" required defaultValue={cur?.account_id ?? group(['253'])[0]?.id} className="input mt-1">{group(['25', '26']).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</Select></label>
            <label>{tx('Purchased')} *<DateField name="acquired_on" required defaultValue={cur?.acquired_on ?? today} className="input mt-1" /></label>
            <label>{tx('Cost')} (TRY) *<input name="cost" required inputMode="decimal" defaultValue={numberInput(cur?.cost)} className="input mt-1 text-end" /></label>
            <label>{tx('Useful life (years)')} *<input name="life_years" required inputMode="decimal" defaultValue={cur ? numberInput(Math.round((cur.life_months / 12) * 100) / 100) : '5'} className="input mt-1 text-end" /></label>
            <label>{tx('Project')}<Select name="project_id" defaultValue={cur?.project_id ?? ''} className="input mt-1"><option value="">—</option>{(projects.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.job_no} · {x.name}</option>)}</Select></label>
            <MoreFields what={[tx('Expense ledger account'), tx('Depreciation starts'), tx('Depreciation booked before this card'), tx('Sold or scrapped on'), tx('Note')].join(', ')}>
              <label>{tx('Expense ledger account')}<Select name="expense_account_id" defaultValue={cur?.expense_account_id ?? ''} className="input mt-1"><option value="">{tx('By the posting rule')}</option>{group(['73', '74', '76', '77']).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</Select></label>
              <label>{tx('Depreciation starts')}<DateField name="start_on" defaultValue={cur?.start_on ?? ''} className="input mt-1" /></label>
              <label className="col-span-2">{tx('Depreciation booked before this card')} (TRY)<input name="opening_amount" inputMode="decimal" defaultValue={numberInput(cur?.opening_amount ?? 0)} className="input mt-1 text-end" /></label>
              <label>{tx('Sold or scrapped on')}<DateField name="disposed_on" defaultValue={cur?.disposed_on ?? ''} className="input mt-1" /></label>
              <label className="col-span-2">{tx('Note')}<textarea name="note" rows={2} maxLength={1000} defaultValue={cur?.note ?? ''} className="input mt-1" /></label>
            </MoreFields>
            <p className="col-span-2">{tx('Depreciation stops after the month it leaves. The sale and the removal from the books are entered by hand as a journal entry.')}</p>
            <button className="btn-gold col-span-2">{tx('Save')}</button>
          </form>
          {cur && Number(cur.accumulated) === Number(cur.opening_amount) && <form action={removeAsset} className="mt-4"><input type="hidden" name="id" value={cur.id} /><ConfirmButton title={tx('Delete this card?')} message={tx('This cannot be undone.')}>{tx('Delete')}</ConfirmButton></form>}
        </SidePanel>)}
    </div>
  );
}
