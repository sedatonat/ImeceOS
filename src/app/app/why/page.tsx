import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Empty, Pill, Section } from '@/components/ui';
import DateField from '@/components/DateField';
import { APPS, appOfPath } from '@/lib/apps';
import { askedText, modulesOf, reasonText, type Why } from '@/lib/why';
import { fmtDay } from '@/lib/format';
import { localName, tx } from '@/lib/tx';
import { PageTitle } from '../supply-chain/PageTitle';
import { answerRequest, askPermission } from './actions';

type Row = { key: string; module: string; name_en: string; name_tr: string; allowed: boolean; reason: string; detail: string | null };

/** "Why can't I do this?": what an action needs, why it is closed, who can do it, and a request to open it. */
export default async function Page(props: { searchParams: Promise<{ p?: string; from?: string; m?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const from = sp.from?.startsWith('/app') ? sp.from.split('?')[0] : null;
  const [one, open] = await Promise.all([
    sp.p ? supabase.rpc('why_one', { p_key: sp.p }).then((r) => { if (r.error) throw new Error(r.error.message); return r.data as Why | null; }) : null,
    supabase.rpc('permission_requests_open').then((r) => (r.data ?? []) as { id: string; who: string; permission: string; name_en: string; name_tr: string; note: string | null; at: string }[]),
  ]);
  const app = (sp.m ? APPS.find((a) => a.key === sp.m) : one ? APPS.find((a) => modulesOf(a.key)[0] === one.module) : from ? appOfPath(from) : undefined) ?? APPS[1];
  const { data, error } = await supabase.rpc('why_list', { p_modules: modulesOf(app.key) });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[], shut = rows.filter((r) => !r.allowed), may = rows.filter((r) => r.allowed);
  const item = (r: Row) => (
    <li key={r.key}><Link href={`?p=${encodeURIComponent(r.key)}&m=${app.key}`} aria-current={one?.key === r.key ? 'true' : undefined} scroll={false} className={`block px-4 py-2.5 text-[13px] hover:bg-surface-2 ${one?.key === r.key ? 'bg-surface-2 font-semibold' : ''}`}>
      {localName(r)}<span className="block text-[12px] font-normal text-muted">{reasonText(r)}</span></Link></li>);

  return (
    <div>
      <PageTitle title={tx('Why can’t I do this?')} sub={tx('What an action needs, why it is closed to you, who can do it, and whom to ask.')} />
      <div className="space-y-5 p-4 sm:p-6">
        {open.length > 0 && (
          <Section title={tx('Permission requests waiting for you')} n={open.length} pad={false}>
            <ul className="divide-y divide-border">{open.map((r) => (
              <li key={r.id} className="flex flex-wrap items-end justify-between gap-3 px-4 py-3">
                <div className="min-w-0 text-[13px]"><p><b>{r.who}</b> · {localName(r)}</p><p className="text-[12px] text-muted">{fmtDay(r.at)}{r.note ? ` · ${r.note}` : ''}</p></div>
                <form action={answerRequest} className="flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={r.id} />
                  <label className="flex flex-col text-[12px] text-muted">{tx('Until (empty = no end)')}<DateField name="until" className="input mt-1 !w-36" /></label>
                  <label className="flex flex-col text-[12px] text-muted">{tx('Note')}<input name="note" maxLength={500} className="input mt-1 !w-44" /></label>
                  <button name="give" value="1" className="btn-gold">{tx('Open the action')}</button><button name="give" value="0" className="btn-ghost">{tx('Refuse')}</button>
                </form>
              </li>))}</ul>
          </Section>
        )}
        {sp.p && !one && <section className="card"><Empty compact title={tx('This action is not known')} text={tx('Choose one from the list below.')} /></section>}
        {one && (
          <section className="card p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3"><h2 className="text-[16px] font-semibold">{localName(one)}</h2><Pill tone={one.allowed ? 'ok' : 'danger'}>{one.allowed ? tx('Open to you') : tx('Closed to you')}</Pill></div>
            <p className="mt-2 text-[14px]">{reasonText(one)}</p>
            {one.read_only ? <p className="mt-1 text-[13px] text-warn">{tx('Your account is read-only: it sees everything but cannot change anything.')}</p> : one.allowed && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-muted">
                <li>{tx('If it still does not work, the record itself may be locked: it is in approval, approved, closed, or its accounting month is closed.')}</li>
                <li>{tx('Some records cannot be approved by the person who opened them.')}</li>
                <li>{tx('Your role may cover only some projects or units.')}</li>
              </ul>)}
            {!one.allowed && (
              <dl className="mt-4 grid gap-4 text-[13px] sm:grid-cols-2">
                <div><dt className="text-[12px] text-muted">{tx('Who can do it now')}</dt><dd className="mt-0.5">{one.people.length ? `${one.people.join(', ')}${one.count > one.people.length ? ` ${tx('and {n} more', { n: one.count - one.people.length })}` : ''}` : tx('Nobody has this permission yet.')}</dd></div>
                <div><dt className="text-[12px] text-muted">{tx('Who gives permissions')}</dt><dd className="mt-0.5">{one.givers.length ? one.givers.join(', ') : tx('Nobody has this permission yet.')}</dd></div>
              </dl>)}
            {one.asked && <p className="mt-4 text-[13px]">{askedText(one.asked)}{one.asked.answer ? ` “${one.asked.answer}”` : ''}</p>}
            {!one.allowed && !one.read_only && one.reason !== 'module_off' && one.asked?.status !== 'open' && one.givers.length > 0 && (
              <form action={askPermission} className="mt-4 flex flex-wrap items-end gap-2 border-t border-border pt-4"><input type="hidden" name="p" value={one.key} />
                <label className="min-w-[220px] flex-1 text-[12px] text-muted">{tx('Why do you need it?')}<input name="note" maxLength={500} className="input mt-1" /></label>
                <button className="btn-gold">{tx('Ask for this permission')}</button>
              </form>)}
          </section>
        )}
        <nav aria-label={tx('Module')} className="flex flex-wrap gap-1.5">{APPS.filter((a) => a.key !== 'supply').map((a) => <Link key={a.key} href={`?m=${a.key}`} scroll={false} aria-current={a.key === app.key ? 'page' : undefined} className={`${a.key === app.key ? 'btn-gold' : 'btn-ghost'} !py-1`}>{a.name}</Link>)}</nav>
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <Section title={tx('Closed to you')} n={shut.length} pad={false}>{shut.length ? <ul className="divide-y divide-border">{shut.map(item)}</ul> : <p className="p-4 text-[13px] text-muted">{tx('Every action of this module is open to you.')}</p>}</Section>
          <Section title={tx('Open to you')} n={may.length} pad={false}>{may.length ? <ul className="divide-y divide-border">{may.map(item)}</ul> : <p className="p-4 text-[13px] text-muted">{tx('No action of this module is open to you.')}</p>}</Section>
        </div>
      </div>
    </div>
  );
}
