import Link from 'next/link';
import { CalendarX2, FileBadge, FileClock, Wallet } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, SidePanel, Stat, StatGrid, StatusTabs, MoreFields, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { amountInput, fmtDay, fmtNum, fmtMoney, pctText } from '@/lib/format';
import { lossOf, PAPER_KINDS } from '@/lib/claims';
import { DAMAGE_KINDS, DAMAGE_NAME } from '@/lib/damages';
import { loadPolicies } from '@/lib/damages-server';
import { leftOf, loadPeople, loadProjectNames } from '@/lib/claims-server';
import { fetchAll } from '@/lib/fetch-all';
import { numberInput } from '@/lib/number';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { cancelPaper, renewPaper, savePaper } from '../actions';
import { savePolicy } from '../damages/actions';
import { Left, PeopleSelect, ProjectPick, ProjectSelect } from '../parts';

/** Insurance, permits, licences and powers of attorney by the day they lapse, and what stops when they do. */
export default async function Papers(props: { searchParams: Promise<{ p?: string; kind?: string; id?: string; new?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), { data: org } = await supabase.rpc('current_org');
  const [{ data }, projects, people, { data: can }] = await Promise.all([
    fetchAll<any>(() => supabase.from('ct_papers').select('*')), loadProjectNames(supabase), loadPeople(supabase), supabase.rpc('has_perm', { p_org: org, p_key: 'contracts.papers.manage' }),
  ]);
  const qs = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); Object.entries({ p: searchParams.p, kind: searchParams.kind, ...o }).forEach(([k, v]) => v && u.set(k, v)); return `/app/contracts/papers?${u}`; };
  const live = data.filter((x) => x.status === 'active' && (!searchParams.p || x.project_id === searchParams.p)), left = (x: any) => leftOf(x.expires_on, today);
  const lapsed = live.filter((x) => x.expires_on && x.expires_on < today), soon = live.filter((x) => left(x) !== null && left(x)! >= 0 && left(x)! <= x.remind_days), kinds = Object.keys(PAPER_KINDS).filter((k) => live.some((x) => x.kind === k));
  const rows = live.filter((x) => !searchParams.kind || x.kind === searchParams.kind).sort((a, b) => (a.expires_on ?? '9999').localeCompare(b.expires_on ?? '9999'));
  const sel = data.find((x) => x.id === searchParams.id), chain: any[] = [];
  for (let x = sel && data.find((y) => y.id === sel.renewed_from); x && chain.length < 20; x = data.find((y) => y.id === x.renewed_from)) chain.push(x);
  const policy = sel?.kind === 'insurance' ? (await loadPolicies(supabase)).find((x) => x.id === sel.id) : undefined;
  const cost = new Map<string, number>();
  for (const x of live) if (x.amount && x.kind === 'insurance') cost.set(x.currency, (cost.get(x.currency) ?? 0) + Number(x.amount));
  const Form = ({ x }: { x?: any }) => (
    <form action={savePaper} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{x && <input type="hidden" name="id" value={x.id} />}
      <Field label={tx('Kind')}><select name="kind" defaultValue={x?.kind ?? searchParams.kind ?? 'insurance'} className="input">{Object.entries(PAPER_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label={tx('Name')} required><input name="title" required maxLength={200} defaultValue={x?.title ?? ''} className="input" /></Field>
      <Field label={tx('Project')} hint={tx('Empty: the whole company')}><ProjectSelect list={projects.list} value={x?.project_id ?? searchParams.p} /></Field>
      <Field label={tx('Starts')}><DateField name="issued_on" defaultValue={x?.issued_on ?? ''} /></Field>
      <Field label={tx('Ends')}><DateField name="expires_on" defaultValue={x?.expires_on ?? ''} /></Field>
      <Field label={tx('Show it how many days before')}><input name="remind_days" inputMode="numeric" defaultValue={numberInput(x?.remind_days ?? 45)} className="input" /></Field>
      <Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={x?.owner_id} /></Field>
      <MoreFields what={[tx('Issued by'), tx('Number'), tx('Person it is for'), tx('Cost'), tx('Currency'), tx('What stops when it lapses'), tx('Note')].join(', ')}>
        <Field label={tx('Issued by')}><input name="issuer" maxLength={160} defaultValue={x?.issuer ?? ''} className="input" /></Field>
        <Field label={tx('Number')}><input name="ref_no" maxLength={80} defaultValue={x?.ref_no ?? ''} className="input" /></Field>
        <Field label={tx('Person it is for')}><input name="person" maxLength={160} defaultValue={x?.person ?? ''} className="input" /></Field>
        <Field label={tx('Cost')}><input name="amount" inputMode="decimal" defaultValue={numberInput(x?.amount)} className="input" /></Field>
        <Field label={tx('Currency')}><Select name="currency" defaultValue={x?.currency ?? 'TRY'} className="input">{['TRY', 'USD', 'EUR', 'RUB', 'IQD'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label={tx('What stops when it lapses')} wide><input name="consequence" maxLength={300} defaultValue={x?.consequence ?? ''} className="input" /></Field>
        <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={x?.note ?? ''} className="input" /></Field>
      </MoreFields>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
    </form>);
  return (
    <div>
      <PageTitle title={tx('Papers that expire')} sub={tx('Insurance, permits, licences and powers of attorney: what stops when one lapses')}>
        <ProjectPick list={projects.list} cur={searchParams.p} keep={{ kind: searchParams.kind }} />
        {can && <Link href={qs({ new: '1' })} scroll={false} className="btn-gold">{tx('Add a paper')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Lapsed')} value={lapsed.length} tone={lapsed.length ? 'danger' : 'ok'} icon={CalendarX2} sub={lapsed[0]?.title ?? tx('Nothing has lapsed')} />
          <Stat label={tx('To renew now')} value={soon.length} tone={soon.length ? 'warn' : 'ok'} icon={FileClock} sub={soon.length ? `${fmtDay(soon.sort((a, b) => a.expires_on.localeCompare(b.expires_on))[0].expires_on)} · ${soon[0].title}` : tx('Nothing to renew')} />
          <Stat label={tx('In force')} value={live.length - lapsed.length} icon={FileBadge} sub={tx('{n} without an end date', { n: live.filter((x) => !x.expires_on).length })} />
          <Stat label={tx('Insurance premiums in force')} value={cost.size ? Array.from(cost).sort((a, b) => b[1] - a[1]).slice(0, 1).map(([c, v]) => `${fmtNum(v, 0)} ${c}`) : '—'} icon={Wallet} sub={cost.size > 1 ? Array.from(cost).sort((a, b) => b[1] - a[1]).slice(1, 4).map(([c, v]) => `${fmtNum(v, 0)} ${c}`).join(' · ') : ' '} />
        </StatGrid>
        <StatusTabs cur={searchParams.kind ?? ''} href={(k) => qs({ kind: k || undefined })} tabs={[{ k: '', l: tx('Everything'), n: live.length }, ...kinds.map((k) => ({ k, l: PAPER_KINDS[k], n: live.filter((x) => x.kind === k).length }))]} />
        <div className="card overflow-x-auto"><table className="tbl min-w-full">
          <thead><tr><th>{tx('Paper')}</th><th>{tx('Ends')}</th><th>{tx('If it lapses')}</th><th>{tx('Project')}</th><th>{tx('In charge')}</th></tr></thead>
          <tbody>{rows.map((x) => { const p = projects.of(x.project_id), n = left(x); return (
            <tr key={x.id}>
              <td className="min-w-[240px]"><Link href={qs({ id: x.id })} scroll={false} className="font-medium hover:text-gold">{x.title}</Link><span className="block text-[11px] text-muted">{[PAPER_KINDS[x.kind], x.issuer, x.ref_no, x.person].filter(Boolean).join(' · ')}</span></td>
              <td className="whitespace-nowrap">{n === null ? <span className="text-[13px] text-muted">{tx('No end date')}</span> : <>{n < 0 || n <= x.remind_days ? <Left days={n} /> : <span className="text-[13px] text-muted">{tx('{n} days left', { n })}</span>}<span className="mt-0.5 block text-[11px] text-muted">{fmtDay(x.expires_on)}</span></>}</td>
              <td className="max-w-[320px] text-[13px] text-muted">{lossOf({ kind: 'paper', step: x.kind, note: x.consequence })}</td>
              <td className="text-[13px]">{p ? `${p.job_no} · ${p.name}` : tx('Whole company')}</td><td className="whitespace-nowrap text-[13px]">{people.name(x.owner_id ?? x.created_by)}</td>
            </tr>); })}</tbody>
        </table>{!rows.length && <Empty title={tx('No papers')} text={tx('Start with the ones that stop the work: site insurance, building licence, blasting and radiation permits.')} />}</div>
      </div>
      {searchParams.new && can && <SidePanel title={tx('Add a paper')} close={qs({ new: undefined })}><Form /></SidePanel>}
      {sel && (
        <SidePanel wide title={sel.title} sub={[PAPER_KINDS[sel.kind], sel.issuer, sel.ref_no].filter(Boolean).join(' · ')} close={qs({ id: undefined })} actions={sel.status === 'active' ? <Left days={left(sel)} /> : <Pill>{sel.status === 'renewed' ? tx('Renewed') : tx('Cancelled')}</Pill>}>
          <div className="space-y-4">
            {can && sel.status === 'active' && sel.expires_on && (
              <section className="card ink p-4"><p className="text-[15px] font-semibold">{tx('Renew')}</p><p className="mt-1 text-[12px] text-muted">{lossOf({ kind: 'paper', step: sel.kind, note: sel.consequence })}</p>
                <form action={renewPaper} className="mt-3 grid items-end gap-2 sm:grid-cols-5"><input type="hidden" name="id" value={sel.id} /><Field label={tx('Starts')}><DateField name="issued_on" defaultValue={sel.expires_on > today ? sel.expires_on : today} /></Field><Field label={tx('Ends')} required><DateField name="expires_on" required /></Field><Field label={tx('New number')}><input name="ref_no" className="input" /></Field><Field label={tx('Cost')}><input name="amount" inputMode="decimal" className="input" placeholder={sel.amount ? fmtNum(sel.amount, 0) : ''} /></Field><button className="btn-gold">{tx('Renew')}</button></form></section>)}
            <Props rows={[[tx('Project'), projects.of(sel.project_id)?.name ?? tx('Whole company')], [tx('Period'), `${fmtDay(sel.issued_on)} – ${fmtDay(sel.expires_on)}`], [tx('Person it is for'), sel.person], [tx('Cost'), sel.amount ? `${fmtMoney(sel.amount)} ${sel.currency}` : '—'], [tx('In charge'), people.name(sel.owner_id ?? sel.created_by)], [tx('Note'), sel.note]]} />
            {policy && <Promises />}
            {chain.length > 0 && <div className="card p-4"><p className="mb-2 text-[13px] font-semibold">{tx('Earlier ones')}</p><ul className="space-y-1 text-[13px]">{chain.map((x) => <li key={x.id} className="flex justify-between gap-3"><Link href={qs({ id: x.id })} scroll={false} className="hover:text-gold">{x.ref_no ?? x.title}</Link><span className="text-muted">{fmtDay(x.issued_on)} – {fmtDay(x.expires_on)}{x.amount ? ` · ${fmtNum(x.amount, 0)} ${x.currency}` : ''}</span></li>)}</ul></div>}
            <div className="card p-4"><p className="mb-2 text-[13px] font-semibold">{tx('Files')}</p><Files supabase={supabase} type="ct_paper" id={sel.id} back="/app/contracts/papers" can={!!can} /></div>
            {can && sel.status === 'active' && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('Correct the record')}</summary><div className="mt-3"><Form x={sel} /></div><form action={cancelPaper} className="mt-3"><input type="hidden" name="id" value={sel.id} /><ConfirmButton title={tx('Not needed any more?')} message={tx('It leaves the list and nobody is reminded; the record and its files stay.')}>{tx('Not needed any more')}</ConfirmButton></form></details>}
          </div>
        </SidePanel>)}
    </div>
  );

  /** What the insurance promises: from this the days, the papers and the expected money of a damage are counted. */
  function Promises() {
    const t = policy!.terms, edit = can && sel.status !== 'cancelled';
    const own = t && [t.excess ? `${fmtMoney(t.excess)} ${sel.currency}` : null, t.excess_pct ? tx('{p} of the damage', { p: pctText(t.excess_pct) }) : null].filter(Boolean).join(` ${tx('or')} `);
    return (
      <section className="card p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[13px] font-semibold">{tx('What the policy promises')}</p><Link href={`/app/contracts/damages${sel.project_id ? `?p=${sel.project_id}` : ''}`} className="text-[12px] text-gold hover:underline">{tx('Insurance damages')}</Link></div>
        {t ? <div className="mt-2"><Props rows={[[tx('Pays for'), t.covers.map((k) => DAMAGE_NAME[k]).join(', ') || '—'], [tx('The insurer has to know'), tx('within {n} days', { n: t.tell_days })], [tx('We carry ourselves'), own || tx('nothing')], [tx('A claim lapses'), tx('{n} months after the damage', { n: t.lapse_months })], [tx('Whom to call'), t.tell_who ?? false]]} /></div>
          : <p className="mt-1 text-[12px] text-muted">{tx('Not entered yet. Without it a damage finds no policy and nobody is told by when the insurer has to know.')}</p>}
        {edit && <details className="mt-3" open={!t}><summary className="cursor-pointer text-[13px] font-semibold">{t ? tx('Change') : tx('Enter from the policy')}</summary>
          <form action={savePolicy} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="paper_id" value={sel.id} />
            <fieldset className="sm:col-span-2"><legend className="label">{tx('Pays for')}</legend><div className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5">{DAMAGE_KINDS.map((k) => <label key={k} className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" name="covers" value={k} defaultChecked={t?.covers.includes(k)} />{DAMAGE_NAME[k]}</label>)}</div></fieldset>
            <Field label={tx('Days to tell the insurer')} hint={tx('often 5')} required><input name="tell_days" required inputMode="numeric" defaultValue={numberInput(t?.tell_days ?? 5)} className="input tabular-nums" /></Field>
            <Field label={tx('Months until the claim lapses')} hint={tx('often 24')} required><input name="lapse_months" required inputMode="numeric" defaultValue={numberInput(t?.lapse_months ?? 24)} className="input tabular-nums" /></Field>
            <Field label={tx('We carry of every damage ({c})', { c: sel.currency })}><input name="excess" inputMode="decimal" defaultValue={amountInput(t?.excess)} className="input tabular-nums" /></Field>
            <Field label={tx('or this share of it, %')} hint={tx('the higher of the two counts')}><input name="excess_pct" inputMode="decimal" defaultValue={numberInput(t?.excess_pct)} className="input tabular-nums" /></Field>
            <Field label={tx('Whom to call')} hint={tx('agent, phone, address for notices')} wide><input name="tell_who" maxLength={300} defaultValue={t?.tell_who ?? ''} className="input" /></Field>
            <button className="btn-ghost sm:col-span-2">{tx('Save')}</button></form></details>}
      </section>);
  }
}
