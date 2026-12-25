'use client';
import { useState } from 'react';
import AmountInput from '@/components/AmountInput';
import { Field } from '@/components/ui';
import { fmtNum, pctText } from '@/lib/format';
import { lowestOf, restAfter } from '@/lib/floor';
import { tx } from '@/lib/tx';

/** "If this flat goes for this price": what the others have to bring then. */
export default function OneFlat({ units, goal, goalRate, bareRate, left, currency }: { units: { id: string; name: string; list: number }[]; goal: number; goalRate: number; bareRate: number; left: number; currency: string }) {
  const [id, setId] = useState(units[0]?.id ?? ''), unit = units.find((u) => u.id === id) ?? units[0], [price, setPrice] = useState<number | null>(null);
  if (!unit) return null;
  const low = lowestOf(unit.list, goalRate) ?? 0, bare = lowestOf(unit.list, bareRate) ?? 0, r = price ? restAfter(goal, left, unit.list, price) : null, more = r && r.rate !== null ? (r.rate - Math.max(0, goalRate)) * (left - unit.list) : 0;
  return (
    <div className="space-y-3 text-[13px]">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
        <Field label={tx('Which one?')}><select value={unit.id} onChange={(e) => { setId(e.target.value); setPrice(null); }} className="input">{units.map((u) => <option key={u.id} value={u.id}>{u.name} · {fmtNum(u.list, 0)}</option>)}</select></Field>
        <Field label={tx('The buyer offers ({c})', { c: currency })}><AmountInput value={price} onChange={setPrice} placeholder={fmtNum(low, 0)} aria-label={tx('The buyer offers ({c})', { c: currency })} /></Field>
      </div>
      <p className="text-muted">{tx('Lowest price {a}, without any profit {b}.', { a: fmtNum(low, 0), b: fmtNum(bare, 0) })}</p>
      {r && <p aria-live="polite" className={`rounded-lg border px-3 py-2 ${price! < bare ? 'border-danger/40 bg-danger/10' : price! < low ? 'border-warn/40 bg-warn/10' : 'border-ok/40 bg-ok/10'}`}>
        {r.rate === null ? (r.rest > 0.5 ? tx('It is the last one: {a} would be missing.', { a: `${fmtNum(r.rest, 0)} ${currency}` }) : tx('It is the last one, and the target is reached.'))
          : r.rest <= 0 ? tx('With this sale the target is reached. The others can go for any price.')
            : more > 0.5 ? tx('The others then have to bring {a} more: {p} of their list prices instead of {q}.', { a: `${fmtNum(more, 0)} ${currency}`, p: pctText(Math.round(r.rate * 1000) / 10), q: pctText(Math.round(goalRate * 1000) / 10) })
              : tx('The others may then go for {p} of their list prices.', { p: pctText(Math.round(r.rate * 1000) / 10) })}</p>}
    </div>
  );
}
