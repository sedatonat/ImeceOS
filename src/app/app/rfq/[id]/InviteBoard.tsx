import Link from 'next/link';
import { Flag } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Details, SidePanel } from '@/components/ui';
import { todayIst } from '@/lib/day';
import { findWords } from '@/lib/find-words';
import { fmtDay, fmtTime } from '@/lib/format';
import { asked, lastDayFor, owing, scopeOf, waiting, type Board, type BoardLine, type Offer } from '@/lib/invite-board';
import { canWrite } from '@/lib/rights';
import { mailReady } from '@/lib/supplier-mail';
import { blockText, vendorBlockReason } from '@/lib/vendors';
import { tx } from '@/lib/tx';
import { announce, inviteFirms, sendResults } from '../invite-actions';
import Candidates from './Candidates';
import FirmPanel from './FirmPanel';
import InviteHead from './InviteHead';
import InviteTable from './InviteTable';
import RfqFiles from './RfqFiles';

const at = (v: string) => `${fmtDay(v)} ${fmtTime(v)}`;

/** The firms of an RFQ: one button invites all of them, the board shows who opened it, who takes part and who has quoted. */
export default async function InviteBoard({ supabase, r, lines: rows, sp }: { supabase: SupabaseClient; r: any; lines: { id: string; item_no: number; description: string; qty: number; unit: string; category_code: string | null }[]; sp: Record<string, string | undefined> }) {
  const base = `/app/rfq/${r.id}?sekme=teklifci`, search = sp.ara?.trim();
  const [may, { data: b, error }, { data: list }, { data: choices }, { data: policy }, { data: people }, { data: prices }, { data: cats }, { count: bare }, { data: found }] = await Promise.all([
    canWrite(supabase, ['rfq_vendors'], r.project_id), supabase.rpc('rfq_board', { p_rfq: r.id }), supabase.rpc('rfq_firm_list', { p_rfq: r.id }), supabase.from('core_choices').select('key, value').in('key', ['rfq.invite_scope', 'rfq.invite_view']),
    supabase.rpc('proc_quote_policy_for', { p_org: r.org_id, p_project: r.project_id }), supabase.rpc('has_perm', { p_org: r.org_id, p_key: 'procurement.supplier_accounts.change' }), supabase.rpc('can_see_price'), supabase.from('category_codes').select('code, name'),
    supabase.from('v_vendors_no_category').select('vendor_id', { count: 'exact', head: true }),
    search ? findWords(supabase.from('vendors').select('id, name, city, status, approved_until').in('status', ['active', 'approved', 'candidate', 'blacklist', 'disabled', 'suspended']).order('name').order('id').limit(25), search, ['name']) : Promise.resolve({ data: null }),
  ]);
  if (error || !b) return <p className="p-6 text-danger">{tx('The board could not be read. Load the page again.')}</p>;
  const board = b as Board, offers = (list ?? []) as Offer[], now = Date.parse(board.now), write = may('rfq_vendors'), name = new Map((cats ?? []).map((c: any) => [c.code, c.name as string])), kept = (k: string) => (choices ?? []).find((c: any) => c.key === k)?.value ?? null;
  const lines: BoardLine[] = rows.map((l) => ({ id: l.id, no: Number(l.item_no), item: l.description, qty: Number(l.qty), unit: l.unit, category: name.get(l.category_code ?? r.category_code ?? '') ?? null }));
  const on = new Map(board.firms.map((f) => [f.vendor, f])), over = !!board.closes_at && Date.parse(board.closes_at) <= now, open = r.status === 'open' && !over, scope = scopeOf(kept('rfq.invite_scope'));
  const fresh = offers.filter((o) => !on.has(o.vendor_id)), candidates = fresh.filter((o) => o.standing === 'candidate'), noted = board.firms.filter((f) => !f.sent_at && f.status !== 'declined').length, firm = sp.firma ? on.get(sp.firma) : undefined;
  const sent = board.firms.filter((f) => f.sent_at).length, done = r.status === 'awarded' || r.status === 'closed', told = board.firms.filter((f) => f.sent_at && f.status === 'quoted').length, shut = board.firms.filter((f) => f.closed).length;
  const { data: signed } = firm && r.nda_required ? await supabase.rpc('vendor_valid_doc', { p_vendor: firm.vendor, p_kind: 'nda', p_project: r.project_id, p_rfq: r.id }) : { data: null }, today = todayIst();
  const { data: notices } = sp.duyuru ? await supabase.from('rfq_messages').select('id, body, created_at').eq('rfq_id', r.id).eq('kind', 'notice').order('created_at', { ascending: false }).order('id').limit(30) : { data: null };
  return (
    <div className="space-y-4 p-4 text-[13px] sm:p-6">
      {open && <InviteHead rfq={r.id} left={{ approved: fresh.length - candidates.length, known: candidates.filter((c) => c.has_mail).length, unknown: candidates.filter((c) => !c.has_mail).length, noted }} asked={sent} owing={waiting(board, now).length} late={owing(board).length} scope={kept('rfq.invite_scope')} everybody={!!r.open_to_all} may={write} mail={mailReady()} notice={`${base}&duyuru=1`} suggest={board.closes_at ? null : lastDayFor(todayIst())} />}
      {r.status === 'open' && over && <p className="card px-4 py-3">{tx('The closing time has passed ({when}). To invite more firms, move it first.', { when: at(board.closes_at!) })} <Link href={`/app/rfq/${r.id}`} className="text-gold underline">{tx('To the terms of the RFQ')}</Link></p>}
      {r.status === 'open' && shut > 0 && (board.sealed && board.closes_at ? <p className="card px-4 py-3">{tx('Closed envelopes: {n}. They open by themselves on {when}; until then nobody can read a price.', { n: shut, when: at(board.closes_at) })}</p>
        : <p className="card flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"><span className="min-w-0 flex-1 basis-72">{tx('Closed envelopes: {n}. Each waits for the technical evaluation of its firm.', { n: shut })}</span><Link href={`/app/rfq/${r.id}?sekme=teknik`} className="btn-ghost">{tx('To the technical evaluation')}</Link></p>)}
      {done && told > 0 && (
        <section className="card flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-4"><Flag size={22} aria-hidden className="text-muted" /><div className="min-w-0 flex-1 basis-72"><h2 className="text-[15px]">{r.results_sent_at ? tx('The firms know the result') : tx('The firms do not know the result yet')}</h2><p className="text-muted">{r.results_sent_at ? tx('Told on {when}. Each firm sees its own place and the reason, never another name or price.', { when: at(r.results_sent_at) }) : tx('Each firm will see its own place and the reason, never another name or price.')}</p></div>
          {!r.results_sent_at && write && <form action={sendResults}><input type="hidden" name="rfq_id" value={r.id} /><button className="btn-gold">{tx('Tell {n} firms the result', { n: told })}</button></form>}</section>)}
      <InviteTable rfq={r.id} start={board} lines={lines} offers={offers.map((o) => [o.vendor_id, o.lines])} candidates={open && scope !== 'approved' ? candidates : []} view={kept('rfq.invite_view') === 'item' ? 'item' : 'table'} open={open} may={write} base={base} least={(policy as any)?.min_quotes ?? 3} prices={`/app/rfq/${r.id}?sekme=teklif`} />
      <RfqFiles supabase={supabase} rfq={r.id} may={write} back={`/app/rfq/${r.id}`} />
      {open && write && candidates.length > 0 && scope !== 'approved' && <Candidates rfq={r.id} list={candidates} lines={lines} all={scope === 'all'} />}
      {open && write && (
        <Details title={tx('Add a firm that is not on the list')} open={!!search}>
          <form className="flex flex-wrap gap-2"><input type="hidden" name="sekme" value="teklifci" /><input name="ara" defaultValue={search} placeholder={tx('Name of the firm')} aria-label={tx('Name of the firm')} className="input min-w-0 flex-1 basis-60" /><button className="btn-ghost">{tx('Search')}</button></form>
          {found && <ul className="mt-3 divide-y divide-border/70">{(found as any[]).map((v) => { const f = on.get(v.id), why = v.status === 'candidate' ? null : blockText(vendorBlockReason(v, today)); return (
            <li key={v.id} className="flex flex-wrap items-center gap-3 py-2"><p className="min-w-0 flex-1"><b className="font-medium">{v.name}</b> <span className="text-muted">{[v.city, v.status === 'candidate' ? tx('Candidate') : null].filter(Boolean).join(' · ')}</span>{why && <span className="block text-[12px] text-warn">{why}</span>}</p>
              {f ? <Link href={`${base}&firma=${v.id}`} className="text-muted underline">{asked(f) ? tx('Already invited') : tx('Already on the list')}</Link> : !why && <form action={inviteFirms}><input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="vendor_id" value={v.id} /><button className="btn-ghost">{tx('Invite')}</button></form>}</li>); })}{!found.length && <li className="py-2 text-muted">{tx('No firm with this name.')}</li>}</ul>}
          <p className="mt-3 text-[12px] text-muted">{tx('Firms come to this page by the category of the items and by earlier orders. {n} active firms have no category and are never found.', { n: bare ?? 0 })} <Link href="/app/vendors?c=none" className="text-gold underline">{tx('Show them')}</Link></p>
        </Details>)}
      {firm && <FirmPanel supabase={supabase} rfq={r.id} f={firm} board={board} sells={lines.filter((l) => offers.find((o) => o.vendor_id === firm.vendor)?.lines.includes(l.no))} open={open} may={write} people={!!people} prices={!!prices} close={base} nda={r.nda_required ? (signed ? tx('NDA is valid') : tx('No valid NDA')) : null} focus={sp.yer} />}
      {sp.duyuru && !firm && (
        <SidePanel title={tx('Write to all firms')} sub={tx('{n} firms can read it. Nobody sees who else is invited.', { n: sent })} close={base}>
          <form action={announce} className="space-y-3"><input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="back" value={base} /><textarea name="body" required rows={6} maxLength={4000} placeholder={tx('For example: the closing day stays, drawings were renewed …')} aria-label={tx('Message')} className="input" /><button className="btn-gold">{tx('Send to all firms')}</button></form>
          <ul className="mt-5 space-y-2.5">{(notices ?? []).map((m: any) => <li key={m.id} className="rounded-lg bg-surface-2 px-3 py-2.5"><span className="text-[12px] text-muted">{at(m.created_at)}</span><p className="whitespace-pre-wrap break-words">{m.body}</p></li>)}</ul>
        </SidePanel>)}
    </div>
  );
}
