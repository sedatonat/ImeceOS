'use client';
import { fmtNum } from '@/lib/format';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { supplyHits, type SupplyRow } from '@/lib/mr-supply';
import { tx } from '@/lib/tx';

/**
 * Stock and duplicate check while a line is entered (W3-09): when a stock code is chosen in the same form,
 * shows free stock in the project's own and other warehouses, open requests and open orders for that code.
 * Advisory only; the reason is asked on the line before the MR goes to approval.
 */
export default function MrSupplyHint({ projectId, mrId, field = 'stock_code' }: { projectId: string; mrId: string; field?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState('');
  const [row, setRow] = useState<SupplyRow | null>(null);

  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const read = () => setCode(((form.elements.namedItem(field) as HTMLInputElement | null)?.value ?? '').trim());
    const clear = () => setCode('');
    form.addEventListener('input', read);
    form.addEventListener('change', read);
    form.addEventListener('reset', clear);
    return () => { form.removeEventListener('input', read); form.removeEventListener('change', read); form.removeEventListener('reset', clear); };
  }, [field]);

  useEffect(() => {
    if (!code) { setRow(null); return; }
    let live = true;
    const t = setTimeout(async () => {
      const { data } = await createClient().rpc('mr_supply_numbers', { p_project: projectId, p_code: code, p_mr: mrId });
      if (live) setRow(((data as SupplyRow[] | null) ?? [])[0] ?? null);
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [code, projectId, mrId]);

  const n = (v: unknown) => fmtNum((v ?? 0) as number | string);
  const hits = supplyHits(row);
  return (
    <div ref={ref} aria-live="polite">
      {code && row && (
        <div className={`rounded-lg border px-3 py-2 text-[12px] ${hits.length ? 'border-warn/50 bg-warn/10' : 'border-border text-muted'}`}>
          <p className="font-medium">{tx('Stock and duplicate check')} · <span className="code">{code}</span></p>
          <p className="mt-0.5">{tx('Free in own warehouse {a} · free in other warehouses {b} · open requests {c} · in transit / open order {d}', { a: n(row.free_qty_project), b: n(row.free_qty_central), c: n(row.open_mr_qty), d: n(row.open_po_qty) })}</p>
          {hits.length > 0 && <p className="mt-0.5 text-warn">{tx('You can still add the line; a reason will be asked before approval.')}</p>}
        </div>
      )}
    </div>
  );
}
