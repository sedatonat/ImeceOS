import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section } from '@/components/ui';
import { dbMessage } from '@/lib/db-message';
import { ago, fmtDateTime, fmtNum } from '@/lib/format';
import { foldLines, TIMINGS, timingName, timingText, topicName, topicText, type Timing } from '@/lib/notice-topics';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { dismissAll, markRead, setTiming } from './actions';

type Group = { topic: string; unread: number; lines: number; waiting: number; latest: string; critical: boolean; timing: Timing };
type Row = { id: string; event: string; title: string; body: string | null; subject: string | null; times: number; critical: boolean; ncr_id: string | null; read_at: string | null; created_at: string; last_at: string | null };
const SHOW = 60;

/** Notifications by topic: one line each, with the time the person chose. ?t=<topic> opens its records. */
export default async function Notifications(props: { searchParams: Promise<{ t?: string }> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const { data, error } = await supabase.rpc('notice_groups');
  if (error) throw new Error(error.message);
  const groups = ((data ?? []) as Group[]).sort((a, b) => Number(b.critical) - Number(a.critical) || Number(b.unread > 0) - Number(a.unread > 0) || b.unread - a.unread || b.latest.localeCompare(a.latest));
  const cur = groups.find((g) => g.topic === sp.t) ?? groups[0];
  const lines = groups.reduce((a, g) => a + g.lines, 0), fresh = groups.filter((g) => g.unread).length;
  let rows: Row[] = [];
  if (cur) {
    const { data: r, error: e } = await supabase.from('notifications').select('id, event, title, body, subject, times, critical, ncr_id, read_at, created_at, last_at').eq('user_id', user.id).eq('topic', cur.topic).is('dismissed_at', null)
      .or(`hold_until.is.null,hold_until.lte.${new Date().toISOString()}`).order('read_at', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false }).limit(1000);
    if (e) throw new Error(e.message);
    rows = foldLines((r ?? []) as Row[]);
  }
  return (
    <div>
      <PageHead title={tx('Notifications')} kicker={tx('Few, but useful')}>
        <form action={markRead}><button className="btn-ghost">{tx('Mark all as read')}</button></form>
        <form action={dismissAll}><button className="btn-ghost">{tx('Dismiss all')}</button></form>
        <Link href="/app/account/notifications" className="btn-ghost">{tx('My preferences')}</Link>
      </PageHead>
      {!cur ? <div className="p-6"><Empty title={tx('No notifications')} text={tx('New ones appear here, one line per topic.')} /></div> : (
        <div className="space-y-5 p-4 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <section className="card ink p-5"><p className="text-[13px] text-muted">{tx('Topics with something new')}</p><p className={`text-[44px] font-semibold leading-tight tabular-nums ${fresh ? '' : 'text-ok'}`}>{fresh}</p><p className="text-[13px] text-muted">{fresh ? tx('one line per topic') : tx('Everything has been read.')}</p></section>
            <section className="card p-5"><p className="text-[13px] text-muted">{tx('Unread records in them')}</p><p className="text-[44px] font-semibold leading-tight tabular-nums">{fmtNum(lines, 0)}</p><p className="text-[13px] text-muted">{tx('nothing is deleted, only grouped')}</p></section>
          </div>
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <Section title={tx('Topics')} pad={false}>
              <ul className="divide-y divide-border/70">{groups.map((g) => (
                <li key={g.topic}><Link href={`?t=${g.topic}#topic`} scroll={false} aria-current={g === cur ? 'true' : undefined} className={`flex min-h-[56px] items-center gap-3 px-4 py-2.5 ${g === cur ? 'bg-gold/10' : 'hover:bg-gold/5'}`}>
                  <b className={`w-12 shrink-0 text-end text-[18px] font-semibold tabular-nums ${g.critical ? 'text-danger' : g.unread ? '' : 'text-muted'}`}>{fmtNum(g.unread, 0)}</b>
                  <span className="min-w-0 flex-1"><b className="block text-[14px] font-semibold">{topicName(g.topic)}</b><span className="block text-[12px] text-muted">{timingName(g.timing)}{g.waiting ? `, ${tx('{n} waiting for the summary', { n: g.waiting })}` : ''}</span></span>
                  {g.critical && <Pill tone="danger">{tx('Critical')}</Pill>}
                </Link></li>))}</ul>
            </Section>
            <div id="topic" className="min-w-0 scroll-mt-20 space-y-5">
              <Section title={topicName(cur.topic)} sub={topicText(cur.topic)}>
                <form action={setTiming}><input type="hidden" name="topic" value={cur.topic} />
                  <fieldset><legend className="mb-2 text-[13px] font-semibold">{tx('When should it tell you?')}</legend>
                    <div className="grid gap-2 sm:grid-cols-2">{TIMINGS.map((t) => (
                      <button key={t} name="timing" value={t} aria-pressed={cur.timing === t} className={`${cur.timing === t ? 'btn-gold' : 'btn-ghost'} !h-auto min-h-[52px] !justify-start text-start`}><span><b className="block text-[14px] font-semibold">{timingName(t)}</b><span className="block text-[12px] font-normal opacity-80">{timingText(t)}</span></span></button>))}</div>
                  </fieldset></form>
                <p className="mt-3 text-[12px] text-muted">{tx('With a later time, or switched off, the e-mail and the phone notification of this topic stop too.')}</p>
              </Section>
              <Section title={tx('Records of this topic')} sub={rows.length > SHOW ? tx('Newest {n} of {total}', { n: SHOW, total: rows.length }) : undefined} pad={false}
                action={cur.unread ? <form action={markRead}><input type="hidden" name="topic" value={cur.topic} /><button className="btn-ghost">{tx('Mark topic as read')}</button></form> : undefined}>
                {!rows.length ? <Empty compact title={tx('These records wait for the summary')} /> : <ul className="divide-y divide-border/70">{rows.slice(0, SHOW).map((r) => (
                  <li key={r.id} className="relative flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 pe-4 ps-6">
                    {!r.read_at && <span aria-label={tx('unread')} className="absolute start-2.5 top-[18px] h-2 w-2 rounded-full bg-gold" />}
                    <a href={`/app/notifications/open/${r.id}`} className={`min-w-0 flex-1 text-[14px] hover:text-gold ${r.read_at ? '' : 'font-semibold'}`}>{dbMessage(r.title)}{r.body && <span className="block text-[12px] font-normal text-muted">{dbMessage(r.body)}</span>}</a>
                    {r.times > 1 && <Pill tone="warn" dot={false}>{tx('{n} days', { n: r.times })}</Pill>}
                    {r.ncr_id && ['pending', 'due', 'overdue'].includes(r.event) && <a href={`/app/site/ncr/${r.ncr_id}?sekme=genel`} className="btn-ghost">{tx('Evidence / action')}</a>}
                    {r.ncr_id && r.event === 'mention' && <a href={`/app/site/ncr/${r.ncr_id}?sekme=sohbet`} className="btn-ghost">{tx('Reply to notification')}</a>}
                    <span className="text-[11px] text-muted" title={fmtDateTime(r.last_at ?? r.created_at)}>{ago(r.last_at ?? r.created_at)}</span>
                  </li>))}</ul>}
              </Section>
            </div>
          </div>
        </div>)}
    </div>
  );
}
