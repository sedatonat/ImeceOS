import Link from 'next/link';
import { tx } from '@/lib/tx';
import { firmPage, lookUp, type Directory } from '@/lib/tradeartery';
import { takeFirm } from '../actions';

/** First step of a new vendor: the firm is looked for in TradeArtery. The form for a new firm opens under the answer. */
export default function FirmSearch({ dir, name, shared }: { dir: Directory | null; name: string; shared: boolean }) {
  if (!dir) return <p className="card p-4 text-sm text-warn">{tx('TradeArtery cannot be reached right now. Try again in a few minutes.')}</p>;
  const hits = name ? lookUp(dir.firms, name) : [];
  return (
    <section className="card space-y-3 p-4">
      <form className="flex flex-wrap items-end gap-2" data-nodraft>
        <label className="min-w-0 flex-1 basis-64"><span className="label">{tx('Company name')}</span><input name="name" defaultValue={name} required minLength={2} maxLength={120} autoFocus={!name} className="input" /></label>
        <button className={name ? 'btn-ghost' : 'btn-gold'}>{tx('Search in TradeArtery')}</button>
      </form>
      {name && hits.length > 0 && <>
        <p className="text-[13px]">{tx('Is it one of these? Then choose it; no new record is needed.')}</p>
        <ul className="divide-y divide-border/60">{hits.map(({ firm }) => (
          <li key={firm.id} className="flex flex-wrap items-center gap-3 py-2">
            <span className="min-w-0 flex-1 basis-56"><span className="block font-medium">{firm.name}</span>
              <span className="block text-[12px] text-muted">{[firm.city, firm.country, firm.materials.slice(0, 80)].filter(Boolean).join(' · ')}</span></span>
            <Link href={firmPage(firm.id)} target="_blank" rel="noopener noreferrer" className="text-[12px] text-gold">{tx('TradeArtery page ↗')}</Link>
            <form action={takeFirm} data-nodraft><input type="hidden" name="firm" value={firm.id} /><button className="btn-ghost !py-1.5">{tx('Choose')}</button></form>
          </li>))}</ul>
      </>}
      {name && <p className="text-[13px] text-muted">{hits.length ? tx('None of these? Fill in the form below.') : tx('TradeArtery has no such company. Fill in the form below.')}{' '}
        {shared && tx('The name, city, country, category, materials, website and landline are added to the public TradeArtery directory. The tax number, contact, e-mail and terms stay here.')}</p>}
    </section>
  );
}
