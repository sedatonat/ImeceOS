'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { BellRing, UserX } from 'lucide-react';
import { Empty, Pill, Stat, StatGrid } from '@/components/ui';
import { emptyRoles, holder, isStuck, isWaiting, KIND, rowTitle, stepName, waitDays, waitTone, type Kind, type Row } from '@/lib/approval-tracker';
import { roleLabel } from '@/lib/approval';
import { fmtDay } from '@/lib/format';
import { tx } from '@/lib/tx';
import { PageTitle } from '../supply-chain/PageTitle';
import { remind } from './actions';

const today = (iso: string | null, now: number) => !!iso && new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }) === new Date(now).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });

export default function Tracker({ rows, all, mayAll, admin, now }: { rows: Row[]; all: boolean; mayAll: boolean; admin: boolean; now: number }) {
  const router = useRouter();
  const [kind, setKind] = useState(''), [msg, setMsg] = useState<{ id: string; text: string; bad: boolean } | null>(null), [busy, start] = useTransition();
  const waiting = rows.filter(isWaiting), done = rows.filter((r) => !isWaiting(r)).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  const shown = waiting.filter((r) => !kind || r.kind === kind).sort((a, b) => a.since.localeCompare(b.since));
  const kinds = Array.from(new Set(waiting.map((r) => r.kind))) as Kind[], empty = emptyRoles(waiting);
  const longest = Math.max(0, ...waiting.map((r) => waitDays(r.since, now)));
  const tab = (on: boolean, href: string, label: string) => <Link href={href} aria-current={on ? 'page' : undefined} className={on ? 'btn-gold' : 'btn-ghost'}>{label}</Link>;
  const send = (r: Row) => start(async () => {
    const x = await remind(r.kind, r.id);
    setMsg({ id: r.id, bad: !!x.error, text: x.error ?? (x.told ? tx('{n} people were reminded', { n: x.told }) : tx('Already reminded today')) });
    if (!x.error) router.refresh();
  });
  return (
    <div>
      <PageTitle title={tx('Approval tracking')} sub={all ? tx('Everything that waits for a decision in the company.') : tx('What you sent, who has it now and for how long.')}>
        {mayAll && <div className="flex gap-1.5">{tab(!all, '/app/approvals', tx('Sent by me'))}{tab(all, '/app/approvals?v=all', tx('Whole company'))}</div>}
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label={tx('Waiting for a decision')} value={waiting.length} />
          <Stat label={tx('Longest wait')} value={waiting.length ? tx('{n} days', { n: longest }) : '—'} tone={longest > 7 ? 'danger' : undefined} />
          <Stat label={tx('Nobody can decide')} value={waiting.filter(isStuck).length} tone={empty.length ? 'danger' : undefined} sub={tx('the role is given to no one')} />
        </StatGrid>

        {empty.length > 0 && (
          <section role="note" className="card flex flex-wrap items-start gap-3 border-danger/50 p-4">
            <UserX aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
            <div className="min-w-0 flex-1 text-[13px]">
              <p className="font-semibold">{tx('The role that has to decide is given to no one. Until then only an administrator can decide.')}</p>
              <ul className="mt-1 text-muted">{empty.map((e) => <li key={e.role}>{roleLabel(e.role)}: {tx('{n} records', { n: e.n })}</li>)}</ul>
            </div>
            {admin ? <Link href="/admin/roles" className="btn-gold">{tx('Give the role to someone')}</Link> : <p className="text-[13px] text-muted">{tx('Ask your administrator to give the role to someone.')}</p>}
          </section>)}

        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
            <h2 className="mr-auto text-[15px] font-semibold">{tx('Waiting for a decision')}</h2>
            {kinds.length > 1 && <select className="input !w-auto" aria-label={tx('Type')} value={kind} onChange={(e) => setKind(e.target.value)}><option value="">{tx('All types')}</option>{kinds.map((k) => <option key={k} value={k}>{KIND[k]} ({waiting.filter((r) => r.kind === k).length})</option>)}</select>}
          </div>
          {shown.length ? (
            <ul className="divide-y divide-border">
              {shown.slice(0, 200).map((r) => {
                const days = waitDays(r.since, now), told = today(r.reminded, now);
                return (
                  <li key={r.kind + r.id} className="grid gap-x-5 gap-y-2 p-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_250px] md:items-center">
                    <div className="min-w-0">
                      <Link href={r.link} className="block truncate text-[14px] font-medium hover:underline">{[r.number, rowTitle(r)].filter(Boolean).join(' · ')}</Link>
                      <p className="mt-0.5 text-[12px] text-muted">{KIND[r.kind]}{all && r.sender && ` · ${tx('sent by {p}', { p: r.sender })}`}</p>
                    </div>
                    <div className="min-w-0 text-[13px]">
                      <p className={r.count ? 'truncate' : 'text-danger'} title={holder(r)}>{holder(r)}</p>
                      <p className="text-[12px] text-muted">{stepName(r)}{r.steps && r.steps > 1 ? ` · ${tx('step {a} of {b}', { a: r.step, b: r.steps })}` : ''}{r.state === 'suspended' && ` · ${tx('put on hold')}`}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 md:justify-end">
                      <Pill tone={waitTone(days)}>{days ? tx('{n} days', { n: days }) : tx('today')}</Pill>
                      {r.count > 0 && r.state === 'waiting' && <button type="button" className="btn-ghost" disabled={busy || told} onClick={() => send(r)}><BellRing aria-hidden className="h-4 w-4" />{told ? tx('Reminded today') : tx('Remind')}</button>}
                      {msg?.id === r.id && <span role="status" className={`text-[12px] ${msg.bad ? 'text-danger' : 'text-ok'}`}>{msg.text}</span>}
                    </div>
                  </li>);
              })}
            </ul>
          ) : <Empty title={tx('Nothing is waiting')} text={all ? undefined : tx('Requisitions, orders, goods receipts, leave, expenses and task cards you send appear here.')} />}
          {shown.length > 200 && <p className="border-t border-border p-3 text-[12px] text-muted">{tx('The {n} longest waiting are listed.', { n: 200 })}</p>}
        </section>

        {!all && done.length > 0 && (
          <section className="card overflow-hidden">
            <h2 className="border-b border-border p-4 text-[15px] font-semibold">{tx('Decided in the last 30 days')}</h2>
            <ul className="divide-y divide-border">
              {done.slice(0, 50).map((r) => (
                <li key={r.kind + r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                  <Pill tone={r.state === 'approved' ? 'ok' : 'danger'}>{r.state === 'approved' ? tx('Approved') : tx('Rejected')}</Pill>
                  <Link href={r.link} className="min-w-0 flex-1 basis-60 truncate text-[14px] hover:underline">{[r.number, rowTitle(r)].filter(Boolean).join(' · ')}</Link>
                  <span className="text-[12px] text-muted">{[r.by, r.at && fmtDay(r.at)].filter(Boolean).join(' · ')}</span>
                  {r.remark && <p className="w-full text-[13px]">{r.remark}</p>}
                </li>))}
            </ul>
          </section>)}
      </div>
    </div>
  );
}
