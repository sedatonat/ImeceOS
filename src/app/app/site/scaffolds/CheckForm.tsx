'use client';
import { useState } from 'react';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import { CHECK_NAME, checksFor, OTHER, pointsOf, type CheckKind, type Scaffold } from '@/lib/scaffolds';
import { tx } from '@/lib/tx';
import { saveCheck } from './actions';

/** Point by point, none of them ticked beforehand: whoever checks has to look at each. One "no" closes it. */
export default function CheckForm({ x, me, today }: { x: Pick<Scaffold, 'id' | 'kind' | 'status' | 'strike_on'>; me: string; today: string }) {
  const kinds = checksFor(x), [kind, setKind] = useState<CheckKind>(kinds[0]), [said, setSaid] = useState<Record<string, string>>({});
  const points: [string, string][] = [...pointsOf(x.kind, kind), [OTHER, tx('Nothing else is wrong')]], bad = points.some(([c]) => said[c] === 'no'), all = points.every(([c]) => said[c]);
  return (
    <form action={saveCheck} className="space-y-3">
      <input type="hidden" name="id" value={x.id} />
      {kinds.length > 1 ? <Field label={tx('Why now')}><select name="check" value={kind} onChange={(e) => { setKind(e.target.value as CheckKind); setSaid({}); }} className="input">{kinds.map((k) => <option key={k} value={k}>{CHECK_NAME[k]}</option>)}</select></Field> : <input type="hidden" name="check" value={kind} />}
      <ul className="divide-y divide-border/60">
        {points.map(([code, label]) => (
          <li key={`${kind}${code}`}><fieldset className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2"><legend className="sr-only">{label}</legend><span className="text-[14px]" aria-hidden>{label}</span>
            <span className="flex gap-1.5">{([['yes', tx('Yes')], ['no', tx('No')]] as const).map(([v, l]) => (
              <label key={v} className={`flex h-10 min-w-[52px] cursor-pointer items-center justify-center rounded-lg border px-2 text-[14px] font-medium focus-within:outline focus-within:outline-2 focus-within:outline-gold ${said[code] === v ? (v === 'yes' ? 'border-ok bg-ok text-canvas' : 'border-danger bg-danger text-canvas') : 'border-border bg-canvas'}`}>
                <input type="radio" name={`p_${code}`} value={v} required checked={said[code] === v} onChange={() => setSaid({ ...said, [code]: v })} className="sr-only" />{l}</label>))}</span></fieldset></li>))}
      </ul>
      <Field label={bad ? tx('What is not in order, and what is done about it') : tx('Remark')} required={said[OTHER] === 'no'}><textarea name="remark" rows={2} maxLength={1000} required={said[OTHER] === 'no'} className="input" /></Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={tx('Who looked at it')} required><input name="person" required maxLength={120} defaultValue={me} className="input" /></Field><Field label={tx('Day')} required><DateField name="on" required max={today} defaultValue={today} /></Field></div>
      {all && <p className={`text-[13px] font-medium ${bad ? 'text-danger' : 'text-ok'}`}>{bad ? (kind === 'strike' ? tx('It has to stay for now.') : tx('The tag turns red: nobody may use it until it is checked again.')) : kind === 'strike' ? tx('It may be taken down.') : tx('The tag turns green: it may be used.')}</p>}
      <button className="btn-gold w-full sm:w-auto">{tx('Save the check')}</button>
    </form>
  );
}
