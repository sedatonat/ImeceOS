import { FileText } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import ConfirmButton from '@/components/ConfirmButton';
import { May, Pill } from '@/components/ui';
import { TECH_RESULT } from '@/lib/grids';
import { tx } from '@/lib/tx';
import { saveTech, saveTechAll } from '../actions';

export type TechFirm = { vendor: string; name: string; result: string | null; notes: string | null; /** its line on the invitation board: the papers hang there */ invite: string | null; /** the price is still in a closed envelope */ shut: boolean };

/** The technical result of every firm that has quoted. A closed envelope opens the moment its firm has passed. */
export default async function TechBoard({ supabase, rfq, firms, may, later }: { supabase: SupabaseClient; rfq: string; firms: TechFirm[]; may: boolean; /** the envelopes of all firms open at the closing hour; until then there is nothing to evaluate */ later: boolean }) {
  const ids = firms.map((f) => f.invite).filter((x): x is string => !!x), { data: papers } = ids.length ? await supabase.from('attachments').select('id, file_name, doc_id').eq('doc_type', 'rfq_offer').eq('category', 'technical').in('doc_id', ids).order('created_at').order('id') : { data: null };
  const waits = firms.filter((f) => !f.result || f.result === 'pending'), shut = waits.filter((f) => f.shut).length, hidden = <input type="hidden" name="rfq_id" value={rfq} />;
  return (
    <section className="card m-4 p-4 text-[13px] sm:m-6">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3"><div className="min-w-0 flex-1 basis-80">
        {shut > 0 && <h2 className="text-[15px]">{tx('The prices of {n} firms are in closed envelopes', { n: shut })}</h2>}
        <p className="text-muted">{shut > 0 ? tx('The envelope of a firm opens as soon as its technical result is "acceptable". The price of a rejected firm stays closed.') : tx('Technical evaluation is mandatory for every vendor who quoted. The price of a technically rejected one is not considered in the award.')}</p></div>
        {may && waits.length > 1 && <form action={saveTechAll}>{hidden}{waits.map((f) => <input key={f.vendor} type="hidden" name="vendor_id" value={f.vendor} />)}
          <ConfirmButton className="btn-gold" good title={tx('Are all {n} firms technically acceptable?', { n: waits.length })} message={shut > 0 ? tx('Their envelopes open at once and everybody who may see prices reads them. This cannot be undone.') : tx('You can still change the result of a single firm afterwards.')} confirmLabel={tx('Yes, all acceptable')}>{tx('All {n} waiting firms are acceptable', { n: waits.length })}</ConfirmButton></form>}
      </div>
      <div className="mt-3 space-y-2">{firms.map((f) => { const own = (papers ?? []).filter((p) => p.doc_id === f.invite); return (
        <May key={f.vendor} write={may}><form action={saveTech} className="grid items-center gap-2 rounded-lg border border-border/60 p-2 sm:grid-cols-6">
          {hidden}<input type="hidden" name="vendor_id" value={f.vendor} />
          <div className="min-w-0 sm:col-span-2"><span className="me-2">{f.name}</span>{f.shut && <Pill tone={f.result === 'rejected' ? 'muted' : 'info'}>{tx('Closed envelope')}</Pill>}
            {own.map((p) => <a key={p.id} href={`/api/file/${p.id}`} className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-muted hover:underline"><FileText size={14} aria-hidden className="shrink-0" /><span className="truncate">{p.file_name}</span></a>)}</div>
          <select name="tech_result" defaultValue={f.result ?? 'pending'} aria-label={tx('Technical evaluation')} className="input">{TECH_RESULT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input name="tech_notes" defaultValue={f.notes ?? ''} placeholder={tx('Reason / condition')} aria-label={tx('Reason / condition')} className="input sm:col-span-2" />
          <button className="btn-ghost">{tx('Save')}</button>
        </form></May>); })}</div>
      {!firms.length && <p className="mt-2 text-muted">{later ? tx('The quotes are closed until the closing hour. The technical evaluation starts then.') : tx('No one has quoted.')}</p>}
    </section>
  );
}
