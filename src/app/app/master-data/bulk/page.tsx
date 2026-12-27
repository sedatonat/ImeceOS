import Link from 'next/link';
import { requireActive, displayName } from '@/lib/session';
import { Empty, Pill, Section, Stat, StatGrid, type Tone } from '@/components/ui';
import ConfirmButton from '@/components/ConfirmButton';
import { regNumbers } from '@/lib/bulk-server';
import { showValue, TARGETS, targetOf } from '@/lib/bulk';
import { humanError } from '@/lib/fail';
import { fmtDateTime } from '@/lib/format';
import { tx, L } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { applyUpdate, dropDraft, readFile, undoUpdate } from './actions';

const STATUS: Record<string, [string, Tone]> = L<Record<string, [string, Tone]>>({ draft: ['Waiting for your approval', 'warn'], applying: ['Not finished', 'danger'], applied: ['Applied', 'ok'], undoing: ['Undo not finished', 'danger'], undone: ['Taken back', 'muted'] });
const STATE: Record<string, [string, Tone]> = L<Record<string, [string, Tone]>>({ pending: ['Will change', 'info'], done: ['Changed', 'ok'], skipped: ['Left as it was', 'muted'], failed: ['Refused', 'danger'], undone: ['Taken back', 'muted'], kept: ['Could not be taken back', 'warn'] });
const SHOWN = 300;

/** Large files are applied in steps; give them time. */
export const maxDuration = 60;

/** Bulk update from Excel: download a list, change it, see the differences, apply them, and take them back when needed. */
export default async function Page(props: { searchParams: Promise<{ id?: string }> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const keys = Object.keys(TARGETS);
  const [may, history, projects] = await Promise.all([
    Promise.all(keys.map((k) => supabase.rpc('bulk_allowed', { p_org: org, p_target: k }).then((r) => !!r.data))),
    supabase.from('bulk_updates').select('*, bulk_update_rows(count)').order('created_at', { ascending: false }).limit(30),
    supabase.from('projects').select('id, job_no, name').order('job_no').limit(1000),
  ]);
  const open = keys.filter((_, i) => may[i]), shut = keys.filter((_, i) => !may[i]);
  const id = /^[0-9a-f-]{36}$/.test(sp.id ?? '') ? sp.id! : null;
  const { data: cur } = id ? await supabase.from('bulk_updates').select('*').eq('id', id).maybeSingle() : { data: null };
  const people = Array.from(new Set([...(history.data ?? []), ...(cur ? [cur] : [])].flatMap((r: any) => [r.created_by, r.undone_by]).filter(Boolean)));
  const { data: names } = people.length ? await supabase.from('profiles').select('id, first_name, last_name, email').in('id', people) : { data: [] as any[] };
  const who = (u: string | null) => { const p = (names ?? []).find((x: any) => x.id === u); return p ? displayName(p) : '—'; };

  return (
    <div>
      <PageTitle title={tx('Bulk update from Excel')} sub={tx('Change many records in one file, see every difference before it is applied, and take it back with one click.')}>
        {cur && <Link href="?" className="btn-ghost">{tx('All lists')}</Link>}
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        {cur ? <One b={cur} me={user.id} who={who} /> : (
          <>
            {open.length ? (
              <div className="grid items-start gap-5 md:grid-cols-2 2xl:grid-cols-3">
                {open.map((k) => { const t = TARGETS[k]; return (
                  <Section key={k} title={t.title} sub={t.about}>
                    <form action="/api/bulk" method="get" data-nodraft className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="list" value={k} />
                      {t.project && (
                        <select name="project" aria-label={tx('Project')} className="input min-w-0 flex-1"><option value="">{tx('All projects')}</option>{(projects.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
                      )}
                      <button className="btn-ghost">{tx('1. Download the list')}</button>
                    </form>
                    <form action={readFile} data-nodraft className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                      <input type="hidden" name="list" value={k} />
                      <input type="file" name="file" accept=".xlsx,.csv" required aria-label={tx('Changed file: {t}', { t: t.title })} className="min-w-0 flex-1 text-[12px]" />
                      <button className="btn-gold">{tx('2. Show the differences')}</button>
                    </form>
                  </Section>); })}
              </div>
            ) : <section className="card"><Empty title={tx('No list is open to you')} text={tx('Bulk update needs its own permission and the permission to change that kind of record. Ask your administrator.')} /></section>}
            {open.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-[12px] text-muted">
                <li>{tx('An empty cell changes nothing. Write - in a cell to empty that field.')}</li>
                <li>{tx('Do not touch the last column. You may delete rows and columns you do not need and sort the list.')}</li>
                <li>{tx('Records are not added or deleted here. Bank details, statuses and approvals cannot be changed in bulk.')}</li>
                {shut.length > 0 && <li>{tx('Not open to you: {list}', { list: shut.map((k) => TARGETS[k].title).join(', ') })}</li>}
              </ul>
            )}
            {!!history.data?.length && (
              <Section title={tx('Earlier bulk updates')} pad={false}>
                <div className="overflow-x-auto"><table className="tbl min-w-full">
                  <thead><tr><th>{tx('List')}</th><th>{tx('File')}</th><th className="num text-end">{tx('Records')}</th><th>{tx('Status')}</th><th>{tx('By')}</th><th>{tx('Date')}</th></tr></thead>
                  <tbody>{(history.data as any[]).map((b) => (
                    <tr key={b.id}>
                      <td className="whitespace-nowrap"><Link href={`?id=${b.id}`} className="text-gold hover:underline">{targetOf(b.target)?.title ?? b.target}</Link></td><td className="max-w-[260px] truncate">{b.file_name}</td>
                      <td className="num">{b.bulk_update_rows?.[0]?.count ?? 0}</td><td><Pill tone={STATUS[b.status][1]}>{STATUS[b.status][0]}</Pill></td><td className="whitespace-nowrap">{who(b.created_by)}</td><td className="whitespace-nowrap">{fmtDateTime(b.applied_at ?? b.created_at)}</td>
                    </tr>))}</tbody>
                </table></div>
              </Section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** The differences of one file: waiting for approval, applied, or taken back. */
async function One({ b, me, who }: { b: any; me: string; who: (u: string | null) => string }) {
  const { supabase } = await requireActive();
  const t = targetOf(b.target)!, states = ['pending', 'done', 'skipped', 'failed', 'undone', 'kept'];
  const [{ data, error }, clash, ...counts] = await Promise.all([
    // What needs a look comes first.
    supabase.from('bulk_update_rows').select('*').eq('update_id', b.id).order('conflict', { ascending: false }).order('n').limit(SHOWN),
    supabase.from('bulk_update_rows').select('id', { count: 'exact', head: true }).eq('update_id', b.id).eq('conflict', true),
    ...states.map((s) => supabase.from('bulk_update_rows').select('id', { count: 'exact', head: true }).eq('update_id', b.id).eq('state', s)),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as any[], n = Object.fromEntries(states.map((s, i) => [s, counts[i].count ?? 0])), total = states.reduce((a, s) => a + n[s], 0), conflicts = clash.count ?? 0;
  const { data: failed } = n.failed || n.kept ? await supabase.from('bulk_update_rows').select('*').eq('update_id', b.id).in('state', ['failed', 'kept']).order('n').limit(100) : { data: [] as any[] };
  const list = [...(failed ?? []), ...rows.filter((r) => !(failed ?? []).some((x: any) => x.id === r.id))];
  const bosses = await regNumbers(supabase, list.flatMap((r) => [r.before.manager_id, r.after.manager_id]));
  const col = (k: string) => t.cols.find((c) => (c.field ?? c.key) === k)!;
  const val = (k: string, v: any) => (k === 'manager_id' ? bosses.get(v) ?? '' : showValue(col(k), v));
  const draft = b.status === 'draft', mine = b.created_by === me;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-[16px] font-semibold">{t.title}</h2><Pill tone={STATUS[b.status][1]}>{STATUS[b.status][0]}</Pill>
        <p className="min-w-0 text-[12px] text-muted">{b.file_name} · {who(b.created_by)} · {fmtDateTime(b.applied_at ?? b.created_at)}{b.undone_at ? ` · ${tx('taken back by {who}, {when}', { who: who(b.undone_by), when: fmtDateTime(b.undone_at) })}` : ''}</p>
      </div>
      <StatGrid cols={3}>
        {draft ? <Stat label={tx('Records to change')} value={total - conflicts} /> : <Stat label={tx('Changed records')} value={n.done + n.kept} tone={n.done ? 'ok' : undefined} sub={n.undone ? tx('{n} taken back', { n: n.undone }) : undefined} />}
        {draft ? <Stat label={tx('Changed by someone else since the download')} value={conflicts} tone={conflicts ? 'warn' : undefined} /> : <Stat label={tx('Left as it was')} value={n.skipped} />}
        {draft ? <Stat label={tx('Total in the file')} value={total} /> : <Stat label={b.status === 'undone' ? tx('Could not be taken back') : tx('Refused')} value={b.status === 'undone' ? n.kept : n.failed} tone={(b.status === 'undone' ? n.kept : n.failed) ? 'danger' : undefined} />}
      </StatGrid>
      <section className="card overflow-hidden">
        <div className="overflow-x-auto"><table className="tbl min-w-full">
          <thead><tr><th>{tx('Record')}</th><th>{tx('Difference')}</th><th>{tx('Status')}</th></tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.id}>
              <td className="min-w-[160px] max-w-[280px] align-top">{r.label}</td>
              <td className="min-w-[260px] align-top"><dl className="space-y-1">{Object.keys(r.after).map((k) => (
                <div key={k} className="flex flex-wrap items-baseline gap-x-2 text-[13px]"><dt className="text-[12px] text-muted">{col(k).label}:</dt>
                  <dd className="min-w-0 break-words"><del className="text-muted">{val(k, r.before[k]) || tx('(empty)')}</del> <span aria-hidden>→</span> <ins className="font-medium no-underline">{val(k, r.after[k]) || tx('(empty)')}</ins></dd></div>))}</dl></td>
              <td className="align-top">{draft && r.conflict ? <Pill tone="warn">{tx('Changed since the download')}</Pill> : <Pill tone={STATE[r.state][1]}>{STATE[r.state][0]}</Pill>}
                {r.message ? <span className="mt-1 block max-w-[260px] text-[12px] text-muted">{humanError(r.message)}</span> : r.state === 'kept' || (r.state === 'skipped' && !draft) ? <span className="mt-1 block max-w-[260px] text-[12px] text-muted">{tx('Someone changed this record in the meantime.')}</span> : null}</td>
            </tr>))}</tbody>
        </table></div>
        {total > list.length && <p className="border-t border-border px-4 py-3 text-[12px] text-muted">{tx('The first {n} of {total} records are shown; all of them are included.', { n: list.length, total })}</p>}
      </section>
      <div className="flex flex-wrap items-center gap-3">
        {draft && mine && (
          <>
            <form action={applyUpdate} data-nodraft className="flex flex-wrap items-center gap-3"><input type="hidden" name="id" value={b.id} />
              {conflicts > 0 && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="conflicts" value="1" defaultChecked={conflicts === total} />{tx('Also overwrite the records someone else changed ({n})', { n: conflicts })}</label>}
              <button className="btn-gold">{tx('Apply the changes')}</button></form>
            <form action={dropDraft}><input type="hidden" name="id" value={b.id} /><button className="btn-ghost">{tx('Discard the file')}</button></form>
          </>
        )}
        {b.status === 'applying' && <form action={applyUpdate}><input type="hidden" name="id" value={b.id} /><button className="btn-gold">{tx('Continue with the rest')}</button></form>}
        {b.status === 'undoing' && <form action={undoUpdate}><input type="hidden" name="id" value={b.id} /><button className="btn-gold">{tx('Continue with the rest')}</button></form>}
        {b.status === 'applied' && n.done > 0 && (
          <form action={undoUpdate}><input type="hidden" name="id" value={b.id} />
            <ConfirmButton className="btn-danger" title={tx('Take back this bulk update?')} message={tx('{n} records return to their old values. A record that was changed again afterwards stays as it is.', { n: n.done })} confirmLabel={tx('Undo')}>{tx('Take back this update')}</ConfirmButton></form>
        )}
        <Link href={t.href} className="text-[13px] text-gold hover:underline">{tx('Open the list')}</Link>
      </div>
    </>
  );
}
