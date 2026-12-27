import type { ReactNode } from 'react';
import Link from 'next/link';
import { CheckCheck, ChevronLeft, Paperclip } from 'lucide-react';
import { BudgetBars, QuoteList, Signals } from '@/components/DecisionFacts';
import { ApprovalTrail, Empty, Pill, StatusTabs } from '@/components/ui';
import { waitDays, waitTone, type Row } from '@/lib/approval-tracker';
import { roleLabel } from '@/lib/approval';
import { shellCounts } from '@/lib/counts';
import { todayIst } from '@/lib/day';
import { decisionsOf, factsOf, KINDS, kindName, leaveIsPlain, leaveText, mineRole, mineTitle, recordHref, signalsOf, whole, type Facts, type LeaveNote, type Mine } from '@/lib/decisions';
import { fmtDateTime, fmtDay } from '@/lib/format';
import { requireActive } from '@/lib/session';
import { sys, tx } from '@/lib/tx';
import { PageTitle } from '../supply-chain/PageTitle';
import DecideBar from './DecideBar';
import Leaves from './Leaves';
import { FactLines, factRows } from './Lines';
import Tracker from './Tracker';

type Search = { v?: string; k?: string; id?: string };
const idOf = (m: Mine) => `${m.kind}-${m.id}`;
const href = (k: string, id?: string) => `/app/approvals?v=mine${k ? `&k=${k}` : ''}${id ? `&id=${id}` : ''}`;

/**
 * One page for decisions. "Waiting for me": the list on the left, on the right everything needed to decide on one record, and the answer.
 * "Sent by me" and "Whole company": who has it now and for how long.
 */
export default async function Page(props: { searchParams: Promise<Search> }) {
  const sp = await props.searchParams;
  const { supabase, user, profile } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: may }, counts] = await Promise.all([supabase.rpc('has_perm', { p_org: org, p_key: 'rapor.approvals.view' }), shellCounts(supabase, profile.role === 'admin', user.id)]);
  const n = counts.decide ?? 0, v = sp.v === 'all' && may ? 'all' : sp.v === 'mine' || (sp.v !== 'sent' && (n > 0 || sp.id)) ? 'mine' : 'sent';
  const tab = (k: string, label: ReactNode) => <Link href={`/app/approvals?v=${k}`} aria-current={v === k ? 'page' : undefined} className={v === k ? 'on' : ''}>{label}</Link>;
  const head = (
    <PageTitle title={tx('Approvals')} sub={v === 'mine' ? tx('What waits for your decision, with everything you need to know to decide.') : v === 'all' ? tx('Everything that waits for a decision in the company.') : tx('What you sent, who has it now and for how long.')}>
      <span className="seg">{tab('mine', <>{tx('Waiting for me')}{n > 0 && <span className="ms-1.5 tabular-nums">{n}</span>}</>)}{tab('sent', tx('Sent by me'))}{may && tab('all', tx('Whole company'))}</span>
    </PageTitle>);
  if (v === 'mine') return <div>{head}<Waiting sp={sp} /></div>;
  const { data, error } = await supabase.rpc('approval_tracker', { p_all: v === 'all' });
  if (error) throw new Error(error.message);
  return <div>{head}<Tracker key={v} rows={(data ?? []) as Row[]} all={v === 'all'} admin={profile.role === 'admin'} now={Date.now()} /></div>;
}

async function Waiting({ sp }: { sp: Search }) {
  const { supabase } = await requireActive();
  const mine = await decisionsOf(supabase), today = todayIst(), now = Date.now();
  if (!mine.length) return <Empty icon={CheckCheck} title={tx('Nothing waits for your decision')} text={tx('When somebody sends you a requisition, an order or a leave request, it stands here.')} />;
  const kinds = KINDS.map(([k, l]) => ({ k: k as string, l, n: mine.filter((m) => m.kind === k).length })).filter((x) => x.n);
  const k = kinds.length === 1 ? kinds[0].k : kinds.some((x) => x.k === sp.k) ? sp.k! : '';
  let list = k ? mine.filter((m) => m.kind === k) : mine;
  const notes = k === 'leave' ? ((await supabase.rpc('approval_leaves', { p_ids: list.map((m) => m.id) })).data ?? {}) as Record<string, LeaveNote> : null;
  const plain = new Set(notes ? list.filter((m) => leaveIsPlain(m, notes[m.id], today)).map((m) => m.id) : []);
  if (plain.size) list = [...list.filter((m) => plain.has(m.id)), ...list.filter((m) => !plain.has(m.id))]; // those that take one press first
  const asked = sp.id ? list.find((m) => idOf(m) === sp.id) : undefined, cur = asked ?? list[0], at = list.indexOf(cur), next = list[at + 1] ?? list[at - 1];
  const facts = await factsOf(supabase, cur.kind, cur.id);
  const wait = (m: Mine) => { const d = waitDays(m.since, now); return { d, text: d ? tx('waiting for {n} days', { n: d }) : tx('just arrived'), cls: { danger: 'text-danger', warn: 'text-warn', muted: '' }[waitTone(d)] }; };
  const label = (m: Mine) => kindName(m.kind);

  return (
    <div className="p-4 sm:p-6">
      {kinds.length > 1 && <div className={asked ? 'hidden lg:block' : ''}><StatusTabs cur={k} href={(x) => href(x)} tabs={[{ k: '', l: tx('All'), n: mine.length }, ...kinds]} /></div>}
      {sp.id && !asked && <p role="note" className="pressed mt-4 rounded-xl px-4 py-3 text-[13px]">{tx('That record no longer waits for you. Here is the next one.')}</p>}
      <div className={`grid items-start gap-5 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)] ${kinds.length > 1 ? 'mt-4' : ''}`}>
        <section aria-label={tx('Waiting for me')} className={`card flex-col overflow-hidden lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100vh-2rem)] ${asked ? 'hidden' : 'flex'}`}>
          {k === 'leave' ? <Leaves key={list.length} rows={list.map((m) => ({ id: m.id, href: href(k, idOf(m)), name: m.number ?? '', title: mineTitle(m), note: leaveText(m, notes?.[m.id], today), plain: plain.has(m.id), on: m === cur }))} /> : (
            <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
              {list.map((m) => { const w = wait(m); return (
                <li key={idOf(m)}>
                  <Link href={href(k, idOf(m))} aria-current={m === cur ? 'true' : undefined} className={`block rounded-xl px-3 py-2.5 !no-underline ${m === cur ? 'lg:bg-surface-2 lg:shadow-[var(--in)]' : 'hover:bg-surface-2/60'}`}>
                    <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate text-[13.5px] font-semibold">{m.kind === 'expense' ? m.sender : m.number ?? label(m)}</span>{m.amount !== null && <span className="shrink-0 text-[13px] tabular-nums">{whole(m.amount, m.currency ?? '')}</span>}</span>
                    <span className="block truncate text-[13px]">{mineTitle(m)}</span>
                    <span className="block truncate text-[12px] text-muted">{[!k && label(m), m.project, m.hold && tx('put on hold')].filter(Boolean).join(' · ')}{(!k || m.project || m.hold) && ' · '}<span className={w.cls}>{w.text}</span></span>
                  </Link>
                </li>); })}
            </ul>)}
        </section>
        <div className={`min-w-0 flex-col gap-4 lg:flex ${asked ? 'flex' : 'hidden'}`}>
          <Link href={href(k)} className="inline-flex min-h-[40px] items-center gap-1 self-start text-[13px] font-medium text-gold lg:hidden"><ChevronLeft size={16} className="flip-rtl" />{tx('Back to the list ({n})', { n: list.length })}</Link>
          {facts ? <Case m={cur} f={facts} today={today} wait={wait(cur)} label={label(cur)} /> : <p className="card p-4 text-[13px]">{tx('The details of this record cannot be read.')} <Link href={recordHref(cur)} className="text-gold underline">{tx('Open the record')}</Link></p>}
          <DecideBar key={idOf(cur)} kind={cur.kind} id={cur.id} name={cur.number ?? cur.sender ?? mineTitle(cur)} next={next ? href(k, idOf(next)) : '/app/approvals?v=mine'} hold={cur.kind === 'po' || cur.kind === 'mr'} />
        </div>
      </div>
    </div>
  );
}

const Card = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <section className="card min-w-0 p-4"><div className="mb-3 flex items-baseline justify-between gap-3"><h3 className="text-[14px] font-semibold">{title}</h3>{action}</div>{children}</section>);

/** One record with what counts for the decision: warnings, budget, quotes, lines, who decided before. */
function Case({ m, f, today, wait, label }: { m: Mine; f: Facts; today: string; wait: { text: string; cls: string }; label: string }) {
  const h = f.head, amount = h.net ?? m.amount, cur = h.currency ?? m.currency ?? '', rows = factRows(f, m), list = signalsOf(f, today);
  const money2 = f.budget?.length || f.quotes.length;
  return (
    <>
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0 flex-1 basis-72">
            <p className="text-[12px] text-muted">{label}{m.role && ` · ${tx('you decide as {r}', { r: mineRole(m) })}`} · <span className={wait.cls}>{wait.text}</span></p>
            <h2 className="mt-1 text-[19px] font-semibold leading-tight [overflow-wrap:anywhere]">{m.kind === 'expense' ? m.sender : m.number ?? m.sender}</h2>
            <p className="mt-0.5 text-[14px]">{mineTitle(m)}</p>
            {m.hold && <p className="mt-2"><Pill tone="warn">{tx('put on hold')}</Pill></p>}
          </div>
          {amount !== null && amount !== undefined && (
            <p className="text-end"><span className="block text-[24px] font-semibold leading-tight tabular-nums">{whole(amount, cur)}</span>{h.gross > amount && <span className="text-[12px] tabular-nums text-muted">{tx('{a} with VAT', { a: whole(h.gross, cur) })}</span>}</p>)}
        </div>
        <div className="mt-4 border-t border-border/70 pt-4"><Signals list={list} wide /></div>
      </section>
      {!!money2 && (
        <div className={`grid items-start gap-4 ${f.budget?.length && f.quotes.length ? '2xl:grid-cols-2' : ''}`}>
          {!!f.budget?.length && <Card title={tx('Where the money comes from')}><BudgetBars list={f.budget} what={m.kind === 'mr' ? tx('This requisition') : tx('This order')} /></Card>}
          {f.quotes.length > 0 && <Card title={tx('Quotes received')}><QuoteList list={f.quotes} /></Card>}
        </div>)}
      <FactLines f={f} />
      <div className="grid items-start gap-4 2xl:grid-cols-2">
        <Card title={tx('Details')} action={<Link href={recordHref(m)} className="text-[12px] text-gold hover:underline">{tx('Open the record')} →</Link>}>
          <dl className="grid grid-cols-[minmax(90px,130px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
            {rows.map(([a, b]) => <div key={a} className="contents"><dt className="text-muted">{a}</dt><dd className="min-w-0 [overflow-wrap:anywhere]">{b}</dd></div>)}
          </dl>
          {f.files.length > 0 && <ul className="mt-4 flex flex-wrap gap-2 border-t border-border/70 pt-3">{f.files.map((x) => <li key={x.id}><a href={`/api/file/${x.id}`} target="_blank" rel="noreferrer" className="btn-ghost !min-h-0 max-w-[260px] !py-1.5 text-[12.5px]"><Paperclip size={14} className="shrink-0" /><span className="truncate">{x.file}</span></a></li>)}</ul>}
        </Card>
        {f.steps.length > 0 && (
          <Card title={tx('Who decided so far')}>
            <div className="-mt-2"><ApprovalTrail steps={f.steps.map((s, i) => ({ id: String(i), role: s.role ? roleLabel(s.role) : sys(s.label), state: s.decision === 'approved' ? 'ok' : s.decision === 'declined' || s.decision === 'suspended' ? 'bad' : i === f.steps.findIndex((x) => x.decision === 'waiting') ? 'cur' : 'todo', who: s.by && s.at ? `${s.by} · ${fmtDateTime(s.at)}` : undefined, note: s.remarks ?? undefined }))} /></div>
          </Card>)}
      </div>
    </>
  );
}
