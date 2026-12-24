import type { SupabaseClient } from '@supabase/supabase-js';
import { Paperclip } from 'lucide-react';
import { fmtDay, fmtNum } from '@/lib/format';
import { tx } from '@/lib/tx';
import { addRecordFile, removeRecordFile } from './files-actions';
import ConfirmButton from './ConfirmButton';

/** The files of one record: open, add, delete. `type` is the record type the files are kept under. */
export default async function Files({ supabase, type, id, back, can }: { supabase: SupabaseClient; type: string; id: string; back: string; can: boolean }) {
  const { data } = await supabase.from('attachments').select('id, file_name, size_bytes, created_at').eq('doc_type', type).eq('doc_id', id).order('created_at', { ascending: false });
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-border/60">
        {(data ?? []).map((f) => (
          <li key={f.id} className="flex items-center gap-2 py-1.5 text-[13px]">
            <Paperclip size={14} className="shrink-0 text-muted" /><a href={`/api/file/${f.id}`} className="min-w-0 flex-1 truncate text-gold hover:underline">{f.file_name}</a>
            <span className="shrink-0 text-[11px] text-muted">{fmtNum((f.size_bytes ?? 0) / 1024, 0)} KB · {fmtDay(f.created_at)}</span>
            {can && <form action={removeRecordFile}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={back} /><ConfirmButton className="text-[12px] text-danger" title={tx('Delete this file?')} message={f.file_name}>{tx('Delete')}</ConfirmButton></form>}
          </li>))}
      </ul>
      {!data?.length && <p className="text-[12px] text-muted">{tx('No attachments yet.')}</p>}
      {can && (
        <form action={addRecordFile} className="flex flex-wrap items-center gap-2" data-nodraft>
          <input type="hidden" name="doc_type" value={type} /><input type="hidden" name="doc_id" value={id} /><input type="hidden" name="back" value={back} />
          <input type="file" name="file" required aria-label={tx('Add file')} className="min-w-0 flex-1 text-[12px]" /><button className="btn-ghost">{tx('Upload')}</button>
        </form>)}
    </div>
  );
}
