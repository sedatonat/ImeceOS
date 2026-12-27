import { Select } from '@/components/ui';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { FB_STATUS, FB_KIND, fbModuleLabel } from '@/lib/feedback';
import { addComment, toggleVote, updateFeedback } from '../actions';

export default async function Fb(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, profile } = await requireActive();
  const { data: r } = await supabase.from('feedback').select('*').eq('id', params.id).maybeSingle();
  if (!r) notFound();
  const [{ data: com }, { count }] = await Promise.all([supabase.from('feedback_comments').select('*').eq('feedback_id', r.id).order('created_at'), supabase.from('feedback_votes').select('user_id', { count: 'exact', head: true }).eq('feedback_id', r.id)]);
  const st = FB_STATUS.find((s) => s[0] === r.status);
  const admin = ['admin', 'manager'].includes(profile.role);
  return (
    <div>
      <PageHead title={r.title} back={{ href: '/app/feedback', label: tx('Feedback board') }} kicker={`FB-${String(r.ticket_no).padStart(4, '0')} · ${fbModuleLabel(r.module)} · ${FB_KIND.find((k) => k[0] === r.kind)?.[1]} · ${fmtDateTime(r.created_at)}`}>
                <form action={toggleVote}><input type="hidden" name="id" value={r.id} /><button className="btn-ghost">▲ {tx('Votes')} · {count ?? 0}</button></form>
      </PageHead>
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          <section className="card p-4"><p className={`pill ${st?.[2]} border-current`}>{st?.[1]}</p><p className="mt-2 whitespace-pre-wrap text-[14px]">{r.body || '—'}</p>{r.page_url && <p className="mt-2 text-[12px]">{tx('Page')}: <Link href={r.page_url} className="text-gold">{r.page_url}</Link></p>}</section>
          {r.release_note && <section className="card border-ok/40 p-4"><p className="kicker text-ok">{tx('Release note')} · {r.release_version}</p><p className="mt-1 whitespace-pre-wrap text-[13px]">{r.release_note}</p></section>}
          <section className="card p-4"><p className="font-semibold">{tx('Key user comments')} · {com?.length ?? 0}</p>
            {(com ?? []).map((c) => <div key={c.id} className="border-b border-border/60 py-2 text-[13px]"><p className="text-[11px] text-muted">{fmtDateTime(c.created_at)}</p><p className="whitespace-pre-wrap">{c.body}</p></div>)}
            <form action={addComment} className="mt-2 flex gap-2"><input type="hidden" name="id" value={r.id} /><input name="body" required placeholder={tx('Comment, suggestion, sample record')} className="input" /><button className="btn-gold">{tx('Add')}</button></form></section>
        </div>
        <form action={updateFeedback} className="card h-fit space-y-2 p-4">
          <input type="hidden" name="id" value={r.id} />
          <p className="font-semibold">{tx('Product owner')}</p>
          <label className="block text-[11px] text-muted">{tx('Status')}<Select name="status" defaultValue={r.status} disabled={!admin} className="input mt-1">{FB_STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></label>
          <label className="block text-[11px] text-muted">{tx('Priority')}<Select name="priority" defaultValue={r.priority} disabled={!admin} className="input mt-1"><option value="high">{tx('High')}</option><option value="normal">{tx('Normal')}</option><option value="low">{tx('Low')}</option></Select></label>
          <label className="block text-[11px] text-muted">{tx('Version')}<input name="release_version" defaultValue={r.release_version ?? ''} disabled={!admin} className="input mt-1" placeholder="v0.2.0" /></label>
          <label className="block text-[11px] text-muted">{tx('Release note (sent to the requester)')}<textarea name="release_note" defaultValue={r.release_note ?? ''} disabled={!admin} rows={4} className="input mt-1" /></label>
          {admin ? <button className="btn-gold w-full">{tx('Save')}</button> : <p className="text-[11px] text-muted">{tx('The product owner changes the status.')}</p>}
        </form>
      </div>
    </div>
  );
}
