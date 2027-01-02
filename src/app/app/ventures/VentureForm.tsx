import DateField from '@/components/DateField';
import { Field, Select, SidePanel } from '@/components/ui';
import type { loadPeople } from '@/lib/claims-server';
import type { loadProjects } from '@/lib/design-server';
import { amountInput } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';
import { FORM_NAME, type Partner, type Venture } from '@/lib/ventures';
import { PeopleSelect } from '../contracts/parts';
import { saveVenture } from './actions';

const CURRENCIES = ['TRY', 'USD', 'EUR', 'RUB', 'IQD'];

/** The agreement in one form: who the partners are, and the rules that are looked for when it is too late to make them. */
export default function VentureForm({ v, partners, projects, taken, people, close }: { v?: Venture; partners: Partner[]; projects: Awaited<ReturnType<typeof loadProjects>>; taken: Set<string>; people: Awaited<ReturnType<typeof loadPeople>>; close: string }) {
  const rows: (Partner | null)[] = [...partners, ...Array.from({ length: Math.max(2, 4 - partners.length) }, () => null)], ours = rows.findIndex((p) => p?.ours), lead = rows.findIndex((p) => p?.lead);
  return (
    <SidePanel wide title={v ? tx('Edit the venture') : tx('Add a venture')} sub={v?.name ?? tx('One project that several firms build together')} close={close}>
      <form action={saveVenture} className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {v ? <input type="hidden" name="id" value={v.id} /> : <Field label={tx('Project')} required wide><select name="project_id" required defaultValue="" className="input"><option value="">—</option>{projects.live.filter((p) => !taken.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>}
          <Field label={tx('Name')} required wide><input name="name" required maxLength={160} defaultValue={v?.name} className="input" /></Field>
          <Field label={tx('Kind of partnership')} wide><select name="form" defaultValue={v?.form ?? 'joint'} className="input">{(Object.keys(FORM_NAME) as Venture['form'][]).map((k) => <option key={k} value={k}>{FORM_NAME[k]}</option>)}</select></Field>
          <Field label={tx('The account is kept in')}><Select name="currency" defaultValue={v?.currency ?? 'TRY'} className="input">{[...new Set([...CURRENCIES, v?.currency ?? 'TRY'])].map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label={tx('Signed on')}><DateField name="signed_on" defaultValue={v?.signed_on ?? ''} /></Field>
          <Field label={tx('Who looks after it with us')} hint={tx('Gets the reminders')} wide><PeopleSelect name="owner_id" list={people.list} value={v?.owner_id} /></Field>
        </div>
        <fieldset className="space-y-3"><legend className="mb-2 text-[13px] font-semibold">{tx('Partners')}</legend><p className="text-[12px] text-muted">{tx('The shares make 100 percent together. A line without a name is left out.')}</p>
          {rows.map((p, i) => (
            <div key={p?.id ?? `n${i}`} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_110px]"><input type="hidden" name="row" value={i} /><input type="hidden" name={`id_${i}`} value={p?.id ?? ''} />
              <Field label={tx('Firm')}><input name={`name_${i}`} maxLength={160} defaultValue={p?.name ?? ''} className="input" /></Field><Field label={tx('Share, %')}><input name={`share_${i}`} inputMode="decimal" defaultValue={amountInput(p?.share, 6)} className="input tabular-nums" /></Field>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] sm:col-span-2"><label className="flex items-center gap-2"><input type="radio" name="ours" value={i} defaultChecked={ours < 0 ? i === 0 : ours === i} />{tx('This is us')}</label><label className="flex items-center gap-2"><input type="radio" name="lead" value={i} defaultChecked={lead < 0 ? i === 0 : lead === i} />{tx('Leads and keeps the account')}</label></div>
              <details className="sm:col-span-2" open={!!(p?.does || p?.person || p?.contact)}><summary className="cursor-pointer text-[12px] text-muted hover:text-ink">{tx('Its work, who signs, how to reach it')}</summary><div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"><Field label={tx('Its part of the work')}><input name={`does_${i}`} maxLength={300} defaultValue={p?.does ?? ''} className="input" /></Field><Field label={tx('Who may sign')}><input name={`person_${i}`} maxLength={160} defaultValue={p?.person ?? ''} className="input" /></Field><Field label={tx('Phone or e-mail')}><input name={`contact_${i}`} maxLength={200} defaultValue={p?.contact ?? ''} className="input" /></Field></div></details>
            </div>))}
        </fieldset>
        <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2"><legend className="mb-2 text-[13px] font-semibold">{tx('Rules of the agreement')}</legend>
          <Field label={tx('Days to pay')} hint={tx('after a call for money')}><input name="call_days" inputMode="numeric" defaultValue={numberInput(v?.call_days ?? 15)} className="input tabular-nums" /></Field>
          <Field label={tx('Interest for late payment, % a year')}><input name="late_pct" inputMode="decimal" defaultValue={amountInput(v?.late_pct, 6)} className="input tabular-nums" /></Field>
          <Field label={tx('Every partner decides from this amount')}><input name="both_over" inputMode="decimal" defaultValue={amountInput(v?.both_over)} className="input tabular-nums" /></Field>
          <Field label={tx('Days to answer')} hint={tx('no answer then counts as a yes; empty: it never does')}><input name="quiet_days" inputMode="numeric" defaultValue={numberInput(v?.quiet_days)} className="input tabular-nums" /></Field>
          <Field label={tx('What else every partner decides')} wide><textarea name="both_for" rows={2} maxLength={1000} defaultValue={v?.both_for ?? ''} placeholder={tx('Change of the project manager, a claim against the client, a new subcontractor')} className="input" /></Field>
          <Field label={tx('Who decides when the partners disagree')} wide><textarea name="split_rule" rows={2} maxLength={1000} defaultValue={v?.split_rule ?? ''} placeholder={tx('The heads of the firms meet within ten days; after that an expert decides')} className="input" /></Field>
          <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={v?.note ?? ''} className="input" /></Field>
        </fieldset>
        <button className="btn-gold w-full">{tx('Save')}</button>
      </form>
    </SidePanel>);
}
