'use client';
import { amountInput, decimalInput } from '@/lib/format';
import { useState } from 'react';
import DateField from '@/components/DateField';
import { Field, Select } from '@/components/ui';
import type { LabourSite, Ratio } from '@/lib/labour';
import { tx } from '@/lib/tx';
import { saveSite } from '../declaration-actions';

/** How the social security office will look at this site: by the progress payments or by the building. */
export default function SiteForm({ project, site, ratios, classes, starts, ends }: { project: string; site?: LabourSite; ratios: { code: string; name: string; ratio: number }[]; classes: string[]; starts: string | null; ends: string | null }) {
  const [kind, setKind] = useState<LabourSite['kind']>(site?.kind ?? 'contract'), [code, setCode] = useState(site?.ratio_code ?? ''), [ratio, setRatio] = useState(decimalInput(site?.ratio));
  const pick = (c: string) => { setCode(c); const r = ratios.find((x) => x.code === c); if (r) setRatio(decimalInput(r.ratio)); };
  return (
    <form action={saveSite} className="grid grid-cols-2 gap-3">
      <input type="hidden" name="project_id" value={project} /><input type="hidden" name="kind" value={kind} />
      <fieldset className="col-span-2"><legend className="label">{tx('How is the job measured?')}</legend><div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">{([['contract', tx('By the progress payments'), tx('Works for a public body or under a tender')], ['building', tx('By the area of the building'), tx('Private building with a building permit')]] as const).map(([k, l, h]) => (
        <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded-lg border px-3 py-2 text-start text-[13px] ${kind === k ? 'border-gold bg-gold/10' : 'border-border bg-canvas'}`}><b className="block font-semibold">{l}</b><span className="text-[12px] text-muted">{h}</span></button>))}</div></fieldset>
      <Field label={tx('Kind of work')} wide><select name="ratio_code" value={code} onChange={(e) => pick(e.target.value)} className="input"><option value="">{tx('Other, I enter the ratio')}</option>{ratios.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</select></Field>
      <Field label={tx('Labour ratio %')} required><input name="ratio" required inputMode="decimal" value={ratio} onChange={(e) => setRatio(e.target.value)} className="input" /></Field>
      <Field label={tx('Workplace file no.')}><input name="file_no" maxLength={60} defaultValue={site?.file_no ?? ''} className="input" /></Field>
      {kind === 'building' && <><Field label={tx('Building area, m²')} required><input name="area_m2" required inputMode="decimal" defaultValue={amountInput(site?.area_m2, 6)} className="input" /></Field>
        <Field label={tx('Building class')} required hint={tx('As in the building permit')}><Select name="class" required defaultValue={site?.class ?? ''} className="input"><option value="" disabled>{tx('Choose')}</option>{classes.map((c) => <option key={c}>{c}</option>)}</Select></Field></>}
      <Field label={tx('Work started on')}><DateField name="started_on" defaultValue={site?.started_on ?? starts ?? ''} /></Field>
      <Field label={tx('Work finished on')} hint={ends ? tx('By the contract {d}', { d: ends }) : undefined}><DateField name="finished_on" defaultValue={site?.finished_on ?? ''} /></Field>
      <Field label={tx('Clearance letter of')} hint={tx('The office writes that nothing is owed')}><DateField name="cleared_on" defaultValue={site?.cleared_on ?? ''} /></Field>
      <Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={site?.note ?? ''} className="input" /></Field>
      <button className="btn-gold col-span-2">{tx('Save')}</button>
    </form>
  );
}
