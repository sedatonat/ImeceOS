import { tx } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { FB_STATUS, FB_KIND, FB_MODULES, fbModuleLabel } from '@/lib/feedback';
import { createFeedback, toggleVote } from './actions';

/** Feedback and roadmap: in-app tickets, voting, status and release notes instead of "Feedback" lost in e-mail. */
export default async function GeriBildirim(props: { searchParams: Promise<{ g?: string; m?: string; s?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  let q: any = supabase.from('feedback').select('*').order('created_at', { ascending: false }).limit(500);
  if (searchParams.m) q = q.eq('module', searchParams.m);
  if (searchParams.s) q = q.eq('status', searchParams.s);
  const [{ data: rows }, { data: votes }, { data: comments }] = await Promise.all([q, supabase.from('feedback_votes').select('feedback_id, user_id'), supabase.from('feedback_comments').select('feedback_id')]);
  const vc = (id: string) => (votes ?? []).filter((v) => v.feedback_id === id).length;
  const mine = (id: string) => (votes ?? []).some((v) => v.feedback_id === id && v.user_id === user.id);
  const cc = (id: string) => (comments ?? []).filter((c) => c.feedback_id === id).length;
  const board = searchParams.g !== 'liste';
  const sorted = [...(rows ?? [])].sort((a, b) => vc(b.id) - vc(a.id));
  const Card = ({ r }: { r: any }) => (
    <div className="rounded-xl border border-border bg-surface p-3">
      <div className="flex items-start gap-2">
        <form action={toggleVote}><input type="hidden" name="id" value={r.id} /><button title={tx('Vote')} className={`flex w-10 flex-col items-center rounded-lg border px-1 py-1 text-[11px] ${mine(r.id) ? 'border-gold text-gold' : 'border-border text-muted'}`}>▲<b className="text-[13px]">{vc(r.id)}</b></button></form>
        <div className="min-w-0 flex-1"><Link href={`/app/feedback/${r.id}`} className="font-semibold hover:text-gold">{r.title}</Link>
          <p className="text-[11px] text-muted">FB-{String(r.ticket_no).padStart(4, '0')} · {fbModuleLabel(r.module)} · {FB_KIND.find((k) => k[0] === r.kind)?.[1]} · {fmtDate(r.created_at)}{cc(r.id) ? ` · ${tx('{n} comments', { n: cc(r.id) })}` : ''}</p>
          {r.release_version && <p className="text-[11px] text-ok">{tx('Version')} {r.release_version}</p>}</div></div>
    </div>);
  return (
    <div>
      <PageHead title={tx('Feedback and roadmap')} kicker={tx('Module tag · ticket number · key user voting · status · release note goes back to the requester')}>
        <Link href={board ? '?g=liste' : '?'} className="btn-ghost">{board ? tx('List view') : tx('Roadmap board')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <details className="card p-4" open={!rows?.length}>
          <summary className="cursor-pointer font-semibold">{tx('+ New feedback')}</summary>
          <form action={createFeedback} className="mt-3 grid gap-2 sm:grid-cols-4">
            <select name="module" required className="input"><option value="">{tx('Module…')}</option>{FB_MODULES.map((m) => <option key={m} value={m}>{fbModuleLabel(m)}</option>)}</select>
            <select name="kind" className="input">{FB_KIND.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select name="priority" className="input"><option value="normal">{tx('Normal')}</option><option value="high">{tx('High · blocking work')}</option><option value="low">{tx('Low')}</option></select>
            <input name="page_url" placeholder={tx('Related page (optional)')} className="input" />
            <input name="title" required placeholder={tx('Short title')} className="input sm:col-span-4" />
            <textarea name="body" rows={4} placeholder={tx('What happens, what should happen? Sample record number, screen, steps.')} className="input sm:col-span-4" />
            <button className="btn-gold sm:col-span-1">{tx('Send')}</button>
          </form>
        </details>
        <form className="flex flex-wrap gap-2"><select name="m" defaultValue={searchParams.m ?? ''} className="input !w-56"><option value="">{tx('All modules')}</option>{FB_MODULES.map((m) => <option key={m} value={m}>{fbModuleLabel(m)}</option>)}</select>{!board && <select name="s" defaultValue={searchParams.s ?? ''} className="input !w-56"><option value="">{tx('All statuses')}</option>{FB_STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}<input type="hidden" name="g" value={board ? '' : 'liste'} /><button className="btn-ghost">{tx('Filter')}</button></form>
        {board ? (
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">{FB_STATUS.map(([k, l, c]) => { const L = sorted.filter((r) => r.status === k); return (
            <div key={k} className="space-y-2"><p className={`kicker ${c}`}>{l} · {L.length}</p>{L.map((r) => <Card key={r.id} r={r} />)}</div>); })}</div>
        ) : <div className="space-y-2">{sorted.map((r) => <Card key={r.id} r={r} />)}</div>}
      </div>
    </div>
  );
}
