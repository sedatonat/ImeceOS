'use client';
import Link from 'next/link';
import { ChevronDown, HelpCircle, History, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { hasWords } from '@/lib/find-words';
import { tx } from '@/lib/tx';
import { opened } from './Opened';

export type Line = { key: string; href: string; title: string; about: string; place: string };
type Asked = { href: string; title: string; about: string };

const Row = ({ l, place }: { l: Line; place?: boolean }) => (
  <Link href={l.href} className="block rounded-xl px-3 py-2 hover:bg-surface-2">
    <span className="block text-[13px] font-medium text-ink">{l.title}</span>
    <span className="block text-[12px] text-muted">{[l.about, place && l.place].filter(Boolean).join(' · ')}</span>
  </Link>
);

/** Finds a report by what one wants to know: type a few words, take a question asked often, or open a group. */
export default function Finder({ lines, groups, asked }: { lines: Line[]; groups: { name: string; keys: string[] }[]; asked: Asked[] }) {
  const [q, setQ] = useState(''), [last, setLast] = useState<Line[]>([]);
  const by = useMemo(() => new Map(lines.map((l) => [l.key, l])), [lines]);
  useEffect(() => setLast(opened().flatMap((k) => by.get(k) ?? []).slice(0, 4)), [by]);
  const found = useMemo(() => (q.trim() ? {
    asked: asked.filter((a) => hasWords(`${a.title} ${a.about}`, q)), lines: lines.filter((l) => hasWords(`${l.title} ${l.about} ${l.place}`, q)),
  } : null), [q, asked, lines]);
  const Question = ({ a }: { a: Asked }) => (
    <Link href={a.href} className="card relief-sm group flex items-start gap-3 p-4 transition hover:-translate-y-0.5">
      <HelpCircle size={18} aria-hidden className="mt-0.5 shrink-0 text-gold" />
      <span className="min-w-0"><b className="block text-[14px] font-semibold leading-snug">{a.title}</b><span className="mt-0.5 block text-[12px] text-muted">{a.about}</span></span>
    </Link>
  );

  return (
    <div className="space-y-6 p-4 sm:p-6" data-nodraft>
      <label className="relative block max-w-2xl">
        <span className="sr-only">{tx('Find a report')}</span>
        <Search size={18} aria-hidden className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className="input !h-12 !ps-10 text-[15px]" placeholder={tx('What do you want to know? Such as: payment, late, vendor, stock')} />
      </label>
      {found ? (
        <section aria-live="polite" className="space-y-3">
          {found.asked.length + found.lines.length
            ? <p className="text-[13px] text-muted">{tx('{n} reports found', { n: found.asked.length + found.lines.length })}</p>
            : <p className="text-[13px] text-muted">{tx('No report was found. Try another word.')} <Link href="/app/reports/builder" className="text-gold hover:underline">{tx('Build your own report')}</Link></p>}
          {found.asked.length > 0 && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{found.asked.map((a) => <Question key={a.href} a={a} />)}</div>}
          {found.lines.length > 0 && <div className="card grid gap-x-4 p-2 md:grid-cols-2">{found.lines.map((l) => <Row key={l.key} l={l} place />)}</div>}
        </section>
      ) : (
        <>
          {last.length > 0 && (
            <section className="flex flex-wrap items-center gap-2">
              <h2 className="flex items-center gap-1.5 text-[13px] text-muted"><History size={15} aria-hidden />{tx('Opened last')}</h2>
              {last.map((l) => <Link key={l.key} href={l.href} className="btn-ghost relief-sm !py-1.5 text-[13px]">{l.title}</Link>)}
            </section>)}
          <section>
            <h2 className="mb-3 text-[15px] font-semibold">{tx('Asked most often')}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{asked.map((a) => <Question key={a.href} a={a} />)}</div>
          </section>
          <section>
            <h2 className="mb-3 text-[15px] font-semibold">{tx('All reports')}</h2>
            <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
              {groups.map((g) => (
                <details key={g.name} className="card group p-2">
                  <summary className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-[14px] font-semibold hover:bg-surface-2">
                    <span className="min-w-0 flex-1">{g.name}</span><span className="text-[12px] font-normal tabular-nums text-muted">{g.keys.length}</span>
                    <ChevronDown size={16} aria-hidden className="text-muted transition group-open:rotate-180" />
                  </summary>
                  <div className="mt-1 max-h-[60vh] overflow-y-auto">{g.keys.map((k) => <Row key={k} l={by.get(k)!} />)}</div>
                </details>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
