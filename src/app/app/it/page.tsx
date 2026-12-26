import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, Select, SidePanel, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { handleTicket, openTicket, saveAsset } from './actions';
import { tx, L } from '@/lib/tx';
import { fetchAll } from '@/lib/fetch-all';

const ST: Record<string, string> = L({ open: 'Open', in_progress: 'In progress', done: 'Issue resolved', cancelled: 'Called off' });
const AST: Record<string, string> = L({ stock: 'In storage', in_use: 'In use', repair: 'In repair', retired: 'Scrapped' });
const PR: Record<string, string> = L({ low: 'Low', normal: 'Normal', urgent: 'Urgent' });
const CAT: Record<string, string> = L({ hardware: 'Hardware', software: 'Software', account: 'Account / access', network: 'Network / internet', other: 'Other' });
const SLA = L({ text: 'Target (response / resolution): Urgent 1 / 8 h · Normal 4 / 24 h · Low 8 / 72 h' });
/** Lateness is shown on the record, not on the person. */
function late(t: any, now: number) {
  if (t.status === 'done' || t.status === 'cancelled') return null;
  if (t.resolve_due_at && Date.parse(t.resolve_due_at) < now) return tx('Resolution overdue');
  if (!t.first_response_at && t.response_due_at && Date.parse(t.response_due_at) < now) return tx('Response overdue');
  return null;
}

export default async function IT({ searchParams }: { searchParams: { durum?: string; id?: string; q?: string } }) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const [handle, seeAssets, addAsset, changeAsset, { data: tickets }, { data: assets }] = await Promise.all([
    has('it.tickets.change'), has('it.assets.view'), has('it.assets.create'), has('it.assets.change'),
    supabase.from('it_tickets').select('*').order('created_at', { ascending: false }).limit(300),
    fetchAll(() => supabase.from('it_assets').select('*').order('tag')),
  ]);
  const open = searchParams.id === 'yeni' ? addAsset : !!searchParams.id && changeAsset;
  const [{ data: staff }, { data: people }] = await Promise.all([
    handle ? supabase.rpc('core_holders_of', { p_key: 'it.tickets.change' }) : Promise.resolve({ data: [] }),
    open ? fetchAll(() => supabase.rpc('hr_employee_picker'), null) : Promise.resolve({ data: [] }),
  ]);
  const staffName = (id?: string | null) => ((staff ?? []) as { user_id: string; name: string }[]).find((x) => x.user_id === id)?.name ?? null;
  const now = Date.now();
  const lateCount = (tickets ?? []).filter((t) => late(t, now)).length;
  const durum = searchParams.durum ?? 'open';
  const shown = (tickets ?? []).filter((t) => durum === 'hepsi' || (durum === 'gecikmis' ? late(t, Date.now()) : t.status === durum));
  const count = (s: string) => (tickets ?? []).filter((t) => t.status === s).length;
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (assets ?? []).filter((a) => !q || `${a.tag} ${a.model ?? ''} ${a.holder ?? ''} ${a.serial_no ?? ''}`.toLocaleLowerCase('tr-TR').includes(q));
  const sel = searchParams.id === 'yeni' ? {} as any : (assets ?? []).find((a) => a.id === searchParams.id);

  return (
    <div>
      <PageHead title={tx('Support and assets')} kicker={tx('IT department')}>
        {addAsset && <Link href="/app/it?id=yeni" scroll={false} className="btn-ghost">{tx('Add asset')}</Link>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <Section title={tx('Request support')} sub={SLA.text}>
          <form action={openTicket} className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
            <Field label={tx('Problem')} required><input name="title" required className="input" /></Field>
            <Field label={tx('Topic')}><select name="category" defaultValue="other" className="input">{Object.entries(CAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tx('Priority')}><select name="priority" defaultValue="normal" className="input">{Object.entries(PR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <button className="btn-gold">{tx('Send')}</button>
            <Field label={tx('Details')} wide><textarea name="description" rows={2} className="input" /></Field>
          </form>
        </Section>
        <StatusTabs cur={durum} href={(k) => `/app/it?durum=${k}`} tabs={[{ k: 'open', l: tx('Open'), n: count('open'), tone: 'warn' }, { k: 'in_progress', l: tx('In progress'), n: count('in_progress'), tone: 'gold' }, { k: 'gecikmis', l: tx('Overdue count'), n: lateCount, tone: 'danger' }, { k: 'done', l: tx('Solved'), tone: 'ok' }, { k: 'hepsi', l: tx('All tickets') }]} />
        <Section title={handle ? tx('Support requests') : tx('My requests')} pad={false}>
          {!shown.length && <Empty compact title={tx('No tickets')} />}
          <ul className="divide-y divide-border/70">{shown.map((t) => (
            <li key={t.id} className="px-4 py-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{t.title}</span><StatusPill s={t.status} label={ST[t.status]} />{t.priority === 'urgent' && <StatusPill s="urgent" label={tx('Urgent')} />}<Pill tone="muted" dot={false}>{CAT[t.category] ?? tx('Other')}</Pill>{late(t, now) && <Pill tone="danger">{late(t, now)}</Pill>}<span className="ms-auto text-[11px] text-muted">{fmtDateTime(t.created_at)}</span></div>
              <p className="mt-0.5 text-[11px] text-muted">{t.first_response_at ? tx('First response {d}', { d: fmtDateTime(t.first_response_at) }) : tx('Response target {d}', { d: fmtDateTime(t.response_due_at) })} · {tx('Resolution target {d}', { d: fmtDateTime(t.resolve_due_at) })}{staffName(t.assigned_to) ? ` · ${tx('Assignee: {name}', { name: staffName(t.assigned_to) })}` : t.assigned_to === user.id ? ` · ${tx('Assigned to you')}` : ''}</p>
              {t.description && <p className="mt-1 text-muted">{t.description}</p>}
              {t.answer && <p className="mt-1 rounded-lg bg-surface-2 px-2 py-1">{t.answer}</p>}
              {handle && t.status !== 'done' && t.status !== 'cancelled' && (
                <form action={handleTicket} className="mt-2 flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={t.id} />
                  <Select name="assigned_to" defaultValue={t.assigned_to ?? ''} className="input !w-auto" aria-label={tx('Assigned person')}><option value="">{tx('— Not assigned —')}</option>{((staff ?? []) as { user_id: string; name: string }[]).map((x) => <option key={x.user_id} value={x.user_id}>{x.name}</option>)}</Select>
                  <Select name="priority" defaultValue={t.priority} className="input !w-auto" aria-label={tx('Priority')}>{Object.entries(PR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                  <input name="answer" defaultValue={t.answer ?? ''} placeholder={tx('Reply / action taken')} className="input min-w-0 flex-1" />
                  <button name="status" value="in_progress" className="btn-ghost">{tx('Start work')}</button>
                  <button name="status" value="done" className="btn-gold">{tx('Issue resolved')}</button>
                </form>)}
            </li>))}</ul>
        </Section>
        {seeAssets && (
          <Section title={tx('IT assets')} pad={false}>
            <form className="flex gap-2 p-3"><input name="q" defaultValue={searchParams.q} placeholder={tx('Search tag, model, user')} className="input max-w-xs" /><button className="btn-ghost">{tx('Search')}</button></form>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>{tx('Tag')}</th><th>{tx('Category type')}</th><th>Model</th><th>{tx('Used by')}</th><th>{tx('Warranty')}</th><th>{tx('Status')}</th></tr></thead>
                <tbody>{list.slice(0, 200).map((a) => (
                  <tr key={a.id}><td><Link href={`/app/it?id=${a.id}`} scroll={false} className="code text-gold hover:underline">{a.tag}</Link></td><td>{a.kind === 'laptop' ? tx('Laptop') : a.kind}</td><td>{a.model ?? '—'}</td><td>{a.holder ?? '—'}{a.employee_id && <span className="ms-1 text-[11px] text-ok" title={tx('Linked to employee card')}>●</span>}</td><td>{fmtDate(a.warranty_end)}</td><td><StatusPill s={a.status} label={AST[a.status]} /></td></tr>))}</tbody>
              </table>
            </div>
            {list.length > 200 && <p className="border-t border-border px-4 py-2.5 text-[12px] text-muted">{tx('Showing the first {n} of {total}. Search to narrow the list.', { n: 200, total: list.length })}</p>}
          {!list.length && <Empty compact title={tx('No asset records')} />}
          </Section>)}
      </div>
      {sel && (
        <SidePanel title={sel.id ? sel.tag : tx('New asset')} close="/app/it">
          <form action={saveAsset} className="grid gap-3 sm:grid-cols-2" key={sel.id ?? 'yeni'}>
            {sel.id && <input type="hidden" name="id" value={sel.id} />}
            <Field label={tx('Tag')} required><input name="tag" defaultValue={sel.tag} required className="input" /></Field>
            <Field label={tx('Category type')}><input name="kind" defaultValue={sel.kind ?? 'laptop'} className="input" /></Field>
            <Field label={tx('Model')}><input name="model" defaultValue={sel.model ?? ''} className="input" /></Field>
            <Field label={tx('Serial no')}><input name="serial_no" defaultValue={sel.serial_no ?? ''} className="input" /></Field>
            <Field label={tx('Custody holder')} hint={tx('If a card is selected, the custody shows on the employee card and return is requested at exit.')}><Select name="employee_id" defaultValue={sel.employee_id ?? ''} className="input"><option value="">{tx('— No card selected —')}</option>{((people ?? []) as { id: string; reg_no: string; name: string }[]).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.reg_no}</option>)}</Select></Field>
            <Field label={tx('User (free text)')} hint={tx('For a person or team without a card.')}><input name="holder" defaultValue={sel.holder ?? ''} className="input" /></Field>
            <Field label={tx('Status')}><Select name="status" defaultValue={sel.status ?? 'stock'} className="input">{Object.entries(AST).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label={tx('Warranty end')}><DateField name="warranty_end" defaultValue={sel.warranty_end ?? ''} /></Field>
            {(sel.id ? changeAsset : addAsset) && <button className="btn-gold sm:col-span-2">{tx('Save')}</button>}
          </form>
        </SidePanel>)}
    </div>
  );
}
