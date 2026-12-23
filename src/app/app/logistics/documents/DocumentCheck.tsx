'use client';
import { useState, useTransition } from 'react';
import { Check } from 'lucide-react';
import { Empty } from '@/components/ui';
import { checked, DOCS, hasDoc, missing, needs, type Doc, type Trip } from '@/lib/logistics-pages';
import type { ProjectName } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { ProjectSelect, useUrlState } from '../../supply-chain/parts';
import { setDocument } from '../actions';
import { DOC, etaText, statusOf, TripDrawer } from '../parts';

const FIRST = 40;

/** Trips in rows, documents in columns. A red cell is a missing document. */
export default function DocumentCheck({ trips, projects, today, canChange }: { trips: Trip[]; projects: ProjectName[]; today: string; canChange: boolean }) {
  const [project, setProject] = useUrlState('project');
  const [only, setOnly] = useUrlState('missing');
  const [mine, setMine] = useState<Record<string, string[]>>({});
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState('');
  const [error, setError] = useState('');
  const [, start] = useTransition();
  // The order of the first load stays, so a row does not jump away when a mark is saved and the page data comes back.
  const [order] = useState(() => new Map(checked(trips).map((t, i) => [t.code, i])));
  const place = (t: Trip) => order.get(t.code) ?? order.size;
  const rows = checked(trips).sort((a, b) => place(a) - place(b)).filter((t) => !project || t.job === project).map((t) => (mine[t.code] ? { ...t, docs: mine[t.code] } : t));
  const lacking = rows.filter((t) => missing(t).length), shownAll = only ? lacking : rows, shown = all ? shownAll : shownAll.slice(0, FIRST), noList = lacking.filter((t) => t.docs === null).length;
  const name = (job: string) => projects.find((p) => p.job === job)?.name ?? job;
  const most = DOCS.map((d) => ({ d, n: rows.filter((t) => needs(t, d) && !hasDoc(t, d)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 5);
  const mark = (t: Trip, d: Doc) => {
    const has = !hasDoc(t, d), before = t.docs ?? [];
    setMine((m) => ({ ...m, [t.code]: has ? [...before, d] : before.filter((x) => x !== d) })); setError('');
    start(async () => { const r = await setDocument(t.code, d, has); if (r.error) { setMine((m) => { const n = { ...m }; delete n[t.code]; return n; }); setError(r.error); } });
  };
  const sel = rows.find((t) => t.code === open);
  return (
    <div>
      <PageTitle title={tx('Document check')} sub={tx('{n} trips abroad or with a document list, {m} of them have missing documents', { n: rows.length, m: lacking.length })}>
        <div className="flex gap-1.5" role="group" aria-label={tx('Filter')}>{[['', tx('All')], ['1', tx('Only missing')]].map(([v, l]) => <button key={v} type="button" aria-pressed={only === v} onClick={() => setOnly(v)} className={only === v ? 'btn-gold' : 'btn-ghost'}>{l}</button>)}</div>
        <ProjectSelect projects={projects} value={project} onChange={setProject} />
      </PageTitle>
      <div className="grid items-start gap-5 p-4 sm:p-6 2xl:grid-cols-[minmax(0,1fr)_260px]">
        <section className="card overflow-hidden">
          {error && <p role="alert" className="border-b border-border px-4 py-3 text-[13px] text-danger">{error}</p>}
          {!shown.length ? <Empty compact title={rows.length ? tx('No missing documents') : tx('No trips of this project need a document check')} /> : (
            <div className="max-h-[720px] overflow-auto" tabIndex={0} role="region" aria-label={tx('Document check')}>
              <table className="tbl tbl-sticky min-w-[980px]">
                <thead><tr><th>{tx('Trip')}</th><th>{tx('Status')}</th><th>{tx('Arrival')}</th>{DOCS.map((d) => <th key={d} className="w-[88px] !whitespace-normal !text-center leading-tight">{DOC[d]}</th>)}</tr></thead>
                <tbody>{shown.map((t) => (
                  <tr key={t.code}>
                    <td><button type="button" onClick={() => setOpen(t.code)} className="text-start"><span className="block whitespace-nowrap font-medium">{t.origin} → {t.destination}</span><span className="block max-w-[210px] truncate text-[12px] text-muted">{t.cargo || t.code}</span></button></td>
                    <td className="whitespace-nowrap">{statusOf(t)}</td><td className="whitespace-nowrap">{etaText(t, today)}</td>
                    {DOCS.map((d) => {
                      const has = hasDoc(t, d), must = needs(t, d);
                      if (!has && !must) return <td key={d} className="text-center text-[12px] text-muted">{tx('not needed')}</td>;
                      const look = `grid h-8 w-full place-items-center rounded-md text-[12px] font-semibold ${has ? 'bg-ok/15 text-ok' : 'bg-danger text-white'}`, body = has ? <Check aria-hidden size={15} /> : tx('Missing');
                      return <td key={d} className="!px-1 text-center">{canChange ? <button type="button" aria-pressed={has} aria-label={`${DOC[d]}: ${has ? tx('ready') : tx('missing')}`} title={has ? tx('Mark as missing') : tx('Mark as ready')} onClick={() => mark(t, d)} className={`${look} hover:brightness-95`}>{body}</button> : <span className={look} aria-label={has ? tx('ready') : undefined}>{body}</span>}</td>;
                    })}
                  </tr>))}</tbody>
              </table>
              {!all && shownAll.length > FIRST && <div className="p-3 text-center"><button type="button" className="btn-ghost" onClick={() => setAll(true)}>{tx('Show all {n} rows', { n: shownAll.length })}</button></div>}
            </div>)}
        </section>
        <aside className="grid gap-5 sm:grid-cols-2 2xl:grid-cols-1">
          <section className="card p-4"><h2 className="mb-2 text-[16px] font-semibold">{tx('Most often missing')}</h2>
            {most.map((x) => <div key={x.d} className="py-1.5 text-[13px]"><div className="mb-1 flex justify-between gap-2"><span>{DOC[x.d]}</span><b className="font-semibold tabular-nums">{x.n}</b></div><span aria-hidden className="track block h-2 overflow-hidden rounded-full"><span className="block h-full rounded-full bg-gold" style={{ width: `${(x.n / rows.length) * 100}%` }} /></span></div>)}
            {!most.length && <p className="text-[13px] text-muted">{tx('No missing documents')}</p>}
          </section>
          <section className="card space-y-2 p-4 text-[13px] text-muted">
            {canChange && <p>{tx('Click a cell to mark the document as ready or missing. It is saved at once and noted on the trip.')}</p>}
            <p>{tx('Oversize documents are needed only for oversize cargo, T1 only when the trip crosses a border.')}</p>
            {noList > 0 && <p>{tx('No document list was ever entered for {n} trips, so all their documents look missing.', { n: noList })}</p>}
          </section>
        </aside>
      </div>
      {sel && <TripDrawer t={sel} today={today} project={name(sel.job)} onClose={() => setOpen('')} />}
    </div>
  );
}
