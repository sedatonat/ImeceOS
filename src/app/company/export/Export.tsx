'use client';
import { useEffect, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { filePaths, TableFile, type ExTable } from '@/lib/data-export';
import { Zip, ZIP_MAX } from '@/lib/zip';
import { fmtDateTime, fmtNum } from '@/lib/format';
import { dbMessage } from '@/lib/db-message';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

type Result = { url: string; name: string; size: number; tables: number; rows: number; hidden: number; files: number; lost: number };
const AT_ONCE = 4;

/** Reads the tables one after the other in this browser and packs them into one zip; nothing is kept on the server. */
export default function Export() {
  const [kind, setKind] = useState<'xlsx' | 'csv'>('xlsx');
  const [files, setFiles] = useState(true);
  const [step, setStep] = useState<{ done: number; all: number; rows: number; now: string } | null>(null);
  const [error, setError] = useState('');
  const [res, setRes] = useState<Result | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    if (!step) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [step]);
  useEffect(() => () => { stop.current = true; }, []);
  useEffect(() => () => { if (res) URL.revokeObjectURL(res.url); }, [res]);

  async function run() {
    stop.current = false; setError(''); setRes(null); setStep({ done: 0, all: 1, rows: 0, now: '' });
    // A connection of its own: the usual one translates names on the way, an export must carry them as they are kept.
    const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { isSingleton: false });
    const call = async (fn: string, args: object = {}) => {
      for (let i = 0; ; i++) {
        const { data, error: e } = await db.rpc(fn, args);
        if (!e) return data;
        // A dropped connection is tried again; a refusal is not.
        if (i >= 2 || e.code === '42501') throw e;
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      }
    };
    try {
      const man = (await call('export_start')) as { org: string; tables: Omit<ExTable, 'rows'>[] };
      const zip = new Zip(), got = new Map<string, number>(), paths = new Set<string>(), tables: ExTable[] = man.tables.map((t) => ({ ...t, rows: 0 })), queue = [...tables], day = todayIst();
      let done = 0, rows = 0, cut = 0, adding: Promise<void> = Promise.resolve();
      const worker = async () => {
        for (let t = queue.shift(); t && !stop.current; t = queue.shift()) {
          t.rows = Number(await call('export_count', { p_table: t.name }));
          const f = new TableFile(t, kind);
          let after: object | null = null, n = 0;
          if (t.rows) do {
            const p = (await call('export_page', { p_table: t.name, p_after: after, p_limit: 1000 })) as { rows: (string | null)[][]; last: object | null };
            f.add(p.rows); n += p.rows.length; rows += p.rows.length; after = p.last;
            if (files) filePaths(t, p.rows).forEach((x) => paths.add(x));
            setStep({ done, all: tables.length, rows, now: t.name });
          } while (after && !stop.current);
          got.set(t.name, n);
          if (n) { const blob = await f.finish(), name = `${kind}/${t.name}.${kind}`; cut += f.cut; adding = adding.then(() => zip.add(name, blob, kind === 'csv')); await adding; }
          setStep({ done: ++done, all: tables.length, rows, now: t.name });
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, worker));
      let saved = 0, lost = 0;
      for (const p of Array.from(paths)) {
        if (stop.current) break;
        setStep({ done: tables.length, all: tables.length, rows, now: tx('File {i} of {n}', { i: saved + lost + 1, n: paths.size }) });
        const { data } = zip.size < ZIP_MAX ? await db.storage.from('attachments').download(p) : { data: null };
        if (data && zip.size + data.size < ZIP_MAX) { await zip.add(`files/${p}`, data, false); saved++; } else lost++;
      }
      if (stop.current) { setStep(null); return; }
      const hidden = tables.reduce((a, t) => a + Math.max(0, t.rows - (got.get(t.name) ?? 0)), 0);
      const list = new TableFile({ name: 'tables', rows: 0, columns: [{ name: 'table', type: 'text' }, { name: 'in_this_file', type: 'integer' }, { name: 'in_the_system', type: 'integer' }, { name: 'columns', type: 'text' }] }, kind);
      list.add(tables.map((t) => [t.name, String(got.get(t.name) ?? 0), String(t.rows), t.columns.map((c) => `${c.name} (${c.type})`).join(', ')]));
      await zip.add(`tables.${kind}`, await list.finish(), kind === 'csv');
      await zip.add('README.txt', new Blob(['\ufeff', [
        tx('{org}: all data in ImeceOS', { org: man.org }), fmtDateTime(new Date()), '',
        tx('{t} tables, {r} records, {f} files.', { t: got.size, r: fmtNum(rows, 0), f: saved }),
        tx('There is one file for each kind of record. The list “tables” says how many records are in each and what the columns are.'),
        tx('Dates are written as year-month-day, times in world time (UTC). Records are linked through the id columns.'),
        hidden ? tx('{n} records were left out because they are private or not open to the person who took out the data: closed bids, private to-dos and conversations of others.', { n: fmtNum(hidden, 0) }) : '',
        cut ? tx('{n} very long texts were shortened for Excel; the CSV version holds them in full.', { n: cut }) : '',
        lost ? tx('{n} files could not be read or did not fit.', { n: lost }) : '',
      ].filter((x, i) => x || i === 2).join('\r\n')]));
      const blob = zip.finish(), name = `ImeceOS-${day}.zip`, url = URL.createObjectURL(blob);
      setRes({ url, name, size: blob.size, tables: Array.from(got.values()).filter(Boolean).length, rows, hidden, files: saved, lost });
      const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    } catch (e) { setError(dbMessage((e as Error)?.message || tx('The operation could not be completed.'))); stop.current = true; }
    setStep(null);
  }

  const pct = step ? Math.round((step.done / step.all) * 100) : 0;
  return (
    <section className="card space-y-4 p-4 sm:p-5">
      <p className="text-[14px]">{tx('The data belongs to the company. Here you take out all of it in one zip file: every kind of record as its own table, and the attached files.')}</p>
      <fieldset disabled={!!step} className="space-y-2 text-[13px]">
        <legend className="mb-1 text-[12px] text-muted">{tx('Format')}</legend>
        <label className="flex items-start gap-2"><input type="radio" name="kind" checked={kind === 'xlsx'} onChange={() => setKind('xlsx')} className="mt-1" /><span>{tx('Excel')}<span className="block text-[12px] text-muted">{tx('Opens with a double click, for reading and calculating.')}</span></span></label>
        <label className="flex items-start gap-2"><input type="radio" name="kind" checked={kind === 'csv'} onChange={() => setKind('csv')} className="mt-1" /><span>CSV<span className="block text-[12px] text-muted">{tx('For moving to another system.')}</span></span></label>
        <label className="flex items-center gap-2 pt-2"><input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} />{tx('Add the attached files too')}</label>
      </fieldset>
      <ul className="list-disc space-y-1 pl-5 text-[12px] text-muted">
        <li>{tx('The file holds personal and financial data. Keep it in a safe place.')}</li>
        <li>{tx('Each export is written to the log, and the other administrators are told.')}</li>
        <li>{tx('Closed bids, private to-dos and conversations of others are left out; the file says how many.')}</li>
        <li>{tx('Keep this page open until it is ready; it can take a few minutes.')}</li>
      </ul>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      {step ? (
        <div>
          <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={tx('Take out all data')} className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-layer transition-[width]" style={{ width: `${pct}%` }} /></div>
          <div className="mt-2 flex items-center justify-between gap-3 text-[12px] text-muted"><span className="min-w-0 truncate">{tx('{i} of {n} tables, {r} records', { i: step.done, n: step.all, r: fmtNum(step.rows, 0) })} · {step.now}</span><button type="button" onClick={() => { stop.current = true; setStep(null); }} className="btn-ghost shrink-0">{tx('Cancel')}</button></div>
        </div>
      ) : <button type="button" onClick={run} className="btn-gold">{tx('Prepare the file')}</button>}
      {res && !step && (
        <div role="status" className="border-t border-border pt-4 text-[13px]">
          <p><a href={res.url} download={res.name} className="font-semibold text-gold underline">{res.name}</a> · {fmtNum(res.size / 1_048_576, 1)} MB</p>
          <p className="mt-1 text-muted">{tx('{t} tables, {r} records, {f} files.', { t: res.tables, r: fmtNum(res.rows, 0), f: res.files })}{res.hidden ? ` ${tx('Left out: {n} records.', { n: fmtNum(res.hidden, 0) })}` : ''}{res.lost ? ` ${tx('{n} files could not be read or did not fit.', { n: res.lost })}` : ''}</p>
        </div>
      )}
    </section>
  );
}
