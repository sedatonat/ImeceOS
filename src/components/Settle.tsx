'use client';
import { useState, useTransition } from 'react';
import { settle } from '@/app/app/cost/changes/negotiation-actions';
import { settleSum, type Decision, type Kind } from '@/lib/negotiation';
import { numberInput, parseNumber } from '@/lib/number';
import { fmtNum } from '@/lib/format';
import { tx, L, uiLocale } from '@/lib/tx';

type Row = { id: string; code: string; text: string | null; asked: number; now: number; decision: Decision | null };
const CHOICES = L<[Decision, string][]>([['accept', 'Accept'], ['reject', 'Reject'], ['later', 'Leave for later']]);

/** The agreement: a decision and an amount for each line, with the total as you type. */
export default function Settle({ kind, id, rows, currency }: { kind: Kind; id: string; rows: Row[]; currency: string }) {
  const [c, set] = useState<Record<string, { decision: Decision; text: string }>>(() => Object.fromEntries(rows.map((r) => [r.id, { decision: r.decision ?? 'accept', text: numberInput(r.decision === 'reject' ? r.asked : r.now) }])));
  const [error, setError] = useState<string>();
  const [busy, go] = useTransition();
  const lang = uiLocale().startsWith('tr') ? 'tr' : 'en';
  const read = (t: string) => parseNumber(t, lang);
  const sum = settleSum(rows, Object.fromEntries(rows.map((r) => [r.id, { decision: c[r.id].decision, amount: read(c[r.id].text) }])));
  const save = () => go(async () => { const r = await settle(kind, id, rows.map((x) => ({ id: x.id, decision: c[x.id].decision, amount: c[x.id].decision === 'accept' ? read(c[x.id].text) : null }))); setError(r?.error); });
  return (
    <div className="space-y-2">
      {rows.map((r) => {
        const v = c[r.id], put = (p: Partial<typeof v>) => set((o) => ({ ...o, [r.id]: { ...o[r.id], ...p } })), bad = v.decision === 'accept' && !Number.isFinite(read(v.text) ?? NaN);
        return (
          <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] sm:grid-cols-[minmax(0,1fr)_150px_130px]">
            <div className="col-span-2 min-w-0 sm:col-span-1"><p className="truncate">{r.text || r.code}</p><p className="text-[12px] text-muted">{tx('Asked')} <span className="num">{fmtNum(r.asked, 0)}</span></p></div>
            <select value={v.decision} onChange={(e) => put({ decision: e.target.value as Decision })} aria-label={tx('Decision for {t}', { t: r.text || r.code })} className="input">{CHOICES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input value={v.decision === 'accept' ? v.text : ''} disabled={v.decision !== 'accept'} placeholder={v.decision === 'accept' ? undefined : '—'} onChange={(e) => put({ text: e.target.value })} inputMode="decimal" aria-invalid={bad} aria-label={tx('Agreed amount for {t}', { t: r.text || r.code })} className={`input w-[130px] text-end ${bad ? '!border-danger' : ''}`} />
          </div>);
      })}
      <p className="flex flex-wrap justify-end gap-x-5 gap-y-1 text-[13px]"><span className="text-muted">{tx('Asked')} <b className="num text-ink">{fmtNum(sum.asked, 0)}</b></span>{sum.later !== 0 && <span className="text-muted">{tx('For later')} <b className="num text-ink">{fmtNum(sum.later, 0)}</b></span>}<span>{tx('Agreed amount')} <b className="num">{fmtNum(sum.agreed, 0)} {currency}</b></span></p>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      {sum.none && <p className="text-[12px] text-muted">{tx('No line is accepted. Reject the change instead.')}</p>}
      <button type="button" onClick={save} disabled={busy || sum.bad || sum.none} className="btn-gold">{busy ? tx('Saving…') : tx('Save the agreement')}</button>
    </div>
  );
}
