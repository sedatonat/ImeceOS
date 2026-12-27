import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { loadPeople } from '@/lib/claims-server';
import { tx } from '@/lib/tx';
import { readNote } from '../../actions';

const HEAD: Record<string, () => string> = { promise: () => tx('What we promised the client'), exclusion: () => tx('What is not in our price'), assumption: () => tx('What we counted on'), risk: () => tx('Risks we saw') };

/** For the people of the project: what was promised, left out and counted on when the job was priced. No amounts on this page. */
export default async function Handover(props: { params: Promise<{ project: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const [{ data: p }, { data }, people] = await Promise.all([supabase.from('projects').select('id, job_no, name').eq('id', params.project).maybeSingle(), supabase.from('td_notes').select('*').eq('project_id', params.project).order('created_at').limit(500), loadPeople(supabase)]);
  if (!p) notFound();
  const notes = data ?? [], unread = notes.filter((x) => !x.seen_on).length;
  return (
    <div>
      <PageHead title={tx('What the price rests on')} back={{ href: `/app/projects/${p.id}`, label: `${p.job_no} · ${p.name}` }} status={notes.length ? <Pill tone={unread ? 'warn' : 'ok'}>{unread ? tx('{n} not read yet', { n: unread }) : tx('All read')}</Pill> : undefined} />
      <div className="space-y-4 p-4 sm:p-6">
        <p className="max-w-[760px] text-[13px] text-muted">{tx('These were written while the job was being priced. If the site meets something different, it may be a claim: press “Open a claim” beside the line.')}</p>
        {!notes.length && <div className="card"><Empty title={tx('Nothing was handed over')} text={tx('The assumptions of the tender appear here after the hand-over.')} /></div>}
        {Object.keys(HEAD).map((k) => { const xs = notes.filter((x) => x.kind === k); return !!xs.length && (
          <Section key={k} title={HEAD[k]()} n={xs.length} pad={false}><ul className="divide-y divide-border/60">{xs.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]"><span className="min-w-[180px] flex-1">{x.body}{x.seen_on && <span className="block text-[11px] text-muted">{tx('Read by {p} on {d}', { p: people.name(x.seen_by), d: fmtDay(x.seen_on) })}</span>}</span>
              <span className="ms-auto flex shrink-0 items-center gap-3">{(k === 'assumption' || k === 'exclusion') && <Link href={`/app/contracts/claims?new=1&p=${p.id}&title=${encodeURIComponent(x.body.slice(0, 120))}`} className="text-[12px] text-gold hover:underline">{tx('Open a claim')}</Link>}
              {!x.seen_on && <form action={readNote}><input type="hidden" name="note_id" value={x.id} /><button className="btn-ghost">{tx('I have read it')}</button></form>}</span></li>))}</ul></Section>); })}
      </div>
    </div>
  );
}
