import { Pill } from '@/components/ui';
import { CONTAINER_UNSUITED, responsibilities, type IncotermCode } from '@/lib/incoterms';
import { tx } from '@/lib/tx';

/** Who pays main carriage, who insures, who clears import, who unloads (Incoterms 2020, 0095). Renders nothing without a known code. */
export default function IncotermStrip({ code, place, containerised = false }: { code?: string | null; place?: string | null; containerised?: boolean }) {
  const r = responsibilities(code);
  if (!r) return null;
  const P = (p: 'seller' | 'buyer') => <Pill tone={p === 'seller' ? 'info' : 'muted'} dot={false}>{p === 'seller' ? tx('Seller') : tx('Buyer')}</Pill>;
  const alt = CONTAINER_UNSUITED[r.code as IncotermCode];
  return (
    <div className="rounded-lg border border-border/60 p-3 text-[12px]">
      <p className="font-medium"><span className="code text-gold">{r.code}</span>{place ? ` · ${place}` : ''} <span className="text-muted">· Incoterms 2020</span></p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([[tx('Pays main carriage'), r.mainCarriage], [tx('Arranges insurance'), r.insurance], [tx('Import customs'), r.importClearance], [tx('Unloads'), r.unloading]] as const).map(([l, p]) => (
          <div key={l}><p className="text-muted">{l}</p>{P(p)}</div>))}
      </div>
      <p className="mt-2 text-muted">{tx('Risk transfer point')}: <span className="text-ink">{tx(r.riskPoint)}</span></p>
      {containerised && alt && <p className="mt-2 text-warn">{tx('For container loads FCA/CPT/CIP is recommended')} ({r.code} → {alt})</p>}
    </div>
  );
}
