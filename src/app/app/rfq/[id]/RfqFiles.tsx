import { FileText } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import ConfirmButton from '@/components/ConfirmButton';
import { removeRecordFile } from '@/components/files-actions';
import { fmtDay, fmtNum } from '@/lib/format';
import { tx } from '@/lib/tx';
import { addFirmFiles, shareFile } from '../invite-actions';

const size = (b: number | null) => (b == null ? null : b < 1048576 ? `${fmtNum(Math.max(1, b / 1024), 0)} KB` : `${fmtNum(b / 1048576, 1)} MB`);

/** The papers of the RFQ: drawings and specifications that the firms read, and papers that stay in the company. */
export default async function RfqFiles({ supabase, rfq, may, back }: { supabase: SupabaseClient; rfq: string; may: boolean; back: string }) {
  const { data } = await supabase.from('attachments').select('id, file_name, size_bytes, created_at, for_firms').eq('doc_type', 'rfq').eq('doc_id', rfq).order('created_at').order('id'), files = data ?? [], n = files.filter((f) => f.for_firms).length;
  if (!files.length && !may) return null;
  return (
    <section id="belgeler" className="card scroll-mt-4 overflow-hidden">
      <div className="flex flex-wrap items-baseline gap-x-3 px-4 pb-2.5 pt-3.5"><h2 className="text-[15px]">{tx('Documents for the firms ({n})', { n })}</h2><p className="text-[12px] text-muted">{tx('Drawings, specifications, sample contract. Every invited firm finds them on its page.')}</p></div>
      {files.length > 0 && <ul className="divide-y divide-border/70 border-t border-border/70">{files.map((f) => (
        <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2"><FileText size={17} aria-hidden className="shrink-0 text-muted" /><span className="min-w-0 flex-1 basis-52"><a href={`/api/file/${f.id}`} className="block truncate font-medium hover:underline">{f.file_name}</a><span className="text-[12px] text-muted">{[size(f.size_bytes), fmtDay(f.created_at)].filter(Boolean).join(' · ')}</span></span>
          {may ? (
            <form action={shareFile}><input type="hidden" name="rfq_id" value={rfq} /><input type="hidden" name="id" value={f.id} /><input type="hidden" name="on" value={f.for_firms ? '0' : '1'} />
              <button role="switch" aria-checked={f.for_firms} className="flex min-h-[40px] items-center gap-2"><span aria-hidden className={`relative h-[22px] w-10 rounded-full shadow-[var(--in)] transition-colors ${f.for_firms ? 'bg-gold' : 'bg-surface-2'}`}><i className={`absolute top-[3px] h-4 w-4 rounded-full transition-all ${f.for_firms ? 'start-[21px] bg-surface' : 'start-[3px] bg-side'}`} /></span><span className={f.for_firms ? '' : 'text-muted'}>{f.for_firms ? tx('Firms read it') : tx('Only in the company')}</span></button></form>) : <span className="text-muted">{f.for_firms ? tx('Firms read it') : tx('Only in the company')}</span>}
          {may && <form action={removeRecordFile}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={back} /><ConfirmButton className="btn-ghost px-3 py-1 text-[12px] text-danger" title={tx('Delete this file?')} message={f.file_name}>{tx('Delete')}</ConfirmButton></form>}</li>))}</ul>}
      {may && (
        <form action={addFirmFiles} data-nodraft data-reset className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/70 px-4 py-3"><input type="hidden" name="rfq_id" value={rfq} />
          <input type="file" name="file" multiple required aria-label={tx('Add files')} className="min-w-0 flex-1 basis-56" /><label className="flex items-center gap-2"><input type="checkbox" name="share" defaultChecked />{tx('Firms read it')}</label><button className="btn-ghost">{tx('Upload')}</button>
        </form>)}
    </section>
  );
}
