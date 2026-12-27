import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { Hash, Users, User, Building2, Plus, MessageCircle, Trash2, KanbanSquare, ListChecks, ChevronRight, MapPin } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { tx, L, sys, uiLocale } from '@/lib/tx';
import { fmtTime, fmtDateS, STATUS } from '@/lib/format';
import { loadPeople } from '@/lib/tasks-server';
import AutoRefresh from '@/components/AutoRefresh';
import Composer, { StickBottom } from './Composer';
import { createGroup, openDirect, deleteMessage, messageToTodo } from './actions';
import DeleteButton from '@/components/DeleteButton';

export const dynamic = 'force-dynamic';

type Author = { name?: string; title?: string | null; code?: string | null } | null;
type Chan = { id: string; kind: 'company' | 'unit' | 'group' | 'direct'; code: string | null; name: string; unit_id: string | null; last_at: string; unread: number; last_body: string | null; last_author: Author };
type Msg = { id: string; body: string; created_at: string; edited_at: string | null; source: string; mine: boolean; author: Author };
type Unit = { id: string; parent_id: string | null; kind: string; name: string };
type CardChat = { id: string; key: string; title: string; last_at: string; unread: number };
type Rec = { kind: 'mr' | 'po' | 'ncr' | 'card'; number: string; href: string; rows: [string, ReactNode][] };

const ICON = { company: Building2, unit: Hash, group: Users, direct: User } as const;
const HUES = [24, 48, 140, 170, 200, 230, 260, 290, 320, 350];
const hue = (s: string) => HUES[Math.abs(Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)) % HUES.length];
const initials = (n?: string) => (n ?? '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0]).join('').toLocaleUpperCase('tr-TR') || '?';
const day = (d: string) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const KIND_ORDER: Record<string, number> = { department: 0, company: 1, branch: 2, site: 3, warehouse: 4 };
const URGENCY = L<Record<string, string>>({ normal: 'Normal', urgent: 'Urgent', critical: 'Critical' });
const NCR_STATUS = L<Record<string, string>>({ draft: 'Draft', open: 'Open', action: 'Corrective action', verify: 'Verification', approval: 'In approval', closed: 'Closed' });
// Record numbers people write in messages: 20004-200-MR-M100-00297, 20006-200-PO-GEN-00388, NCR-20006-057, and cards: PRC-12, 10001-PRC-17.
const REC_RE = /\b(\d{5}-\d{3}-(?:MR|PO)-[A-Z0-9]+-\d{5}|NCR-\d{5}-\d{3}|(?:\d{5}-)?[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\d{1,6})\b/g;

/** Company messenger: channels follow the organisation chart on the left, the chat in the middle, and the unit's team and the records the chat talks about on the right. */
export default async function Messages(props: { searchParams: Promise<{ c?: string; q?: string; yeni?: string; k?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user, profile } = await requireActive();
  await supabase.rpc('msg_ensure_channels');
  const [{ data: inbox }, { data: chats }, { data: unitRows }] = await Promise.all([
    supabase.rpc('msg_inbox'),
    supabase.rpc('tm_card_chats', { p_limit: 30 }),
    supabase.from('org_units').select('id, parent_id, kind, name'),
  ]);
  const all = (inbox ?? []) as Chan[];
  const units = (unitRows ?? []) as Unit[];
  const unitById = new Map(units.map((u) => [u.id, u]));
  const chanByUnit = new Map(all.filter((c) => c.kind === 'unit' && c.unit_id).map((c) => [c.unit_id!, c]));
  const chName = (c: Chan) => (c.code === 'general' ? tx('General') : c.name);
  const ql = (searchParams.q ?? '').trim().toLocaleLowerCase('tr-TR');
  // A card's conversation (?k=PRC-12): its comments, shown like a channel.
  const { data: card } = searchParams.k ? await supabase.from('tm_items').select('id, key, title, created_at').eq('key', searchParams.k).maybeSingle() : { data: null };
  const cardChats = (chats ?? []) as CardChat[];
  const cur: Chan | undefined = card ? { id: card.id, kind: 'group', code: 'card', name: `${card.key} · ${card.title}`, unit_id: null, last_at: card.created_at, unread: 0, last_body: null, last_author: null } : all.find((c) => c.id === searchParams.c) ?? (searchParams.yeni ? undefined : all.find((c) => c.kind === 'company') ?? all[0]);

  // Path of the open channel in the organisation chart: İmece Holding › İmece İnşaat › Rusya Şubesi.
  const trail: string[] = [];
  for (let u = cur?.unit_id ? unitById.get(cur.unit_id) : undefined; u; u = u.parent_id ? unitById.get(u.parent_id) : undefined) trail.unshift(u.name.split(' · ')[0]);
  const root = units.find((u) => !u.parent_id);

  const [{ data: rows }, { data: people }, { data: team }] = await Promise.all([
    card ? supabase.from('tm_comments').select('id, body, created_at, author_id').eq('item_id', card.id).order('created_at', { ascending: false }).limit(200) : cur ? supabase.rpc('msg_thread', { p_channel: cur.id, p_limit: 200 }) : Promise.resolve({ data: [] }),
    searchParams.yeni ? supabase.rpc('msg_people') : Promise.resolve({ data: [] }),
    cur?.kind === 'unit' && cur.unit_id
      ? supabase.from('hr_employees').select('id, first_name, last_name, title, position_code').eq('unit_id', cur.unit_id).is('end_date', null).order('position_code', { nullsFirst: false }).limit(40)
      : Promise.resolve({ data: [] }),
  ]);
  const { people: staff, P } = card ? await loadPeople(supabase) : { people: [], P: {} as Record<string, string> };
  const msgs = (card ? ((rows ?? []) as any[]).map((c): Msg => ({ id: c.id, body: c.body, created_at: c.created_at, edited_at: null, source: 'card', mine: c.author_id === user.id, author: { name: P[c.author_id] ?? tx('Unknown'), title: staff.find((p) => p.id === c.author_id)?.title } }))
    : ((rows ?? []) as Msg[]).slice()).reverse();
  if (card) { if (!profile.read_only) await supabase.from('tm_comment_reads').upsert({ user_id: user.id, item_id: card.id, read_at: new Date().toISOString() }, { onConflict: 'user_id,item_id' }); }
  else if (cur && !profile.read_only) await supabase.from('msg_reads').upsert({ user_id: user.id, channel_id: cur.id, read_at: new Date().toISOString() }, { onConflict: 'user_id,channel_id' });

  // Records the conversation talks about, newest mention first (at most 3 cards).
  const nums: string[] = card ? [card.key] : [];
  for (const m of msgs.slice().reverse()) for (const x of m.body.match(REC_RE) ?? []) if (!nums.includes(x)) nums.push(x);
  const mrN = nums.filter((n) => n.includes('-MR-')), poN = nums.filter((n) => n.includes('-PO-')), ncrN = nums.filter((n) => n.startsWith('NCR-'));
  const tmN = nums.filter((n) => !n.startsWith('NCR-') && !mrN.includes(n) && !poN.includes(n));
  const [mrQ, poQ, ncrQ, tmQ, stQ, madeQ, myQ] = await Promise.all([
    mrN.length ? supabase.from('mr').select('id, number, title, status, urgency, ros_date, projects(name), rfq(rfq_vendors(status))').in('number', mrN) : Promise.resolve({ data: [] }),
    poN.length ? supabase.from('po').select('id, number, title, status, currency, projects(name), vendors(name)').in('number', poN) : Promise.resolve({ data: [] }),
    ncrN.length ? supabase.from('ncr').select('id, number, title, status, severity, due_date, projects(name)').in('number', ncrN) : Promise.resolve({ data: [] }),
    tmN.length ? supabase.from('tm_items').select('key, title, status, due_date, assignee:profiles!tm_items_assignee_id_fkey(first_name, last_name)').in('key', tmN.slice(0, 60)) : Promise.resolve({ data: [] }),
    supabase.from('tm_statuses').select('code, name'),
    !card && msgs.length ? supabase.from('tm_items').select('key, source_ref').eq('source', 'message').in('source_ref', msgs.map((m) => m.id)) : Promise.resolve({ data: [] }),
    supabase.from('tm_items').select('key, title').or(`assignee_id.eq.${user.id},reporter_id.eq.${user.id}`).is('archived_at', null).order('updated_at', { ascending: false }).limit(200),
  ]);
  const made = new Map(((madeQ.data ?? []) as any[]).map((x) => [x.source_ref as string, x.key as string])); // messages already turned into a card
  const tmStatus = new Map(((stQ.data ?? []) as any[]).map((x) => [x.code, sys(x.name)]));
  const one = (x: any) => (Array.isArray(x) ? x[0] : x);
  const st = (s: string) => STATUS[s]?.label ?? s;
  const recs = new Map<string, Rec>();
  for (const r of (mrQ.data ?? []) as any[]) {
    const v = ((r.rfq ?? []) as any[]).flatMap((q) => q.rfq_vendors ?? []);
    recs.set(r.number, { kind: 'mr', number: r.number, href: `/app/requisitions/${r.id}`, rows: [
      [tx('Project'), one(r.projects)?.name ?? '—'], [tx('Material'), r.title.split(' · ').pop()], [tx('Urgency'), URGENCY[r.urgency] ?? r.urgency ?? '—'],
      [tx('Status'), st(r.status)], [tx('Quotes'), v.length ? tx('{a} / {b} received', { a: v.filter((x: any) => x.status === 'quoted').length, b: v.length }) : tx('No RFQ yet')],
      ...(r.ros_date ? [[tx('Needed on site'), fmtDateS(r.ros_date)] as [string, ReactNode]] : []),
    ] });
  }
  for (const r of (poQ.data ?? []) as any[]) recs.set(r.number, { kind: 'po', number: r.number, href: `/app/orders/${r.id}`, rows: [
    [tx('Project'), one(r.projects)?.name ?? '—'], [tx('Subject'), r.title], [tx('Supplier'), one(r.vendors)?.name ?? '—'], [tx('Status'), st(r.status)],
  ] });
  for (const r of (ncrQ.data ?? []) as any[]) recs.set(r.number, { kind: 'ncr', number: r.number, href: `/app/site/ncr/${r.id}`, rows: [
    [tx('Project'), one(r.projects)?.name ?? '—'], [tx('Subject'), r.title], [tx('Status'), NCR_STATUS[r.status] ?? r.status],
    ...(r.due_date ? [[tx('Due'), fmtDateS(r.due_date)] as [string, ReactNode]] : []),
  ] });
  for (const r of (tmQ.data ?? []) as any[]) { const a = one(r.assignee); recs.set(r.key, { kind: 'card', number: r.key, href: `/app/tasks/i/${r.key}`, rows: [
    [tx('Subject'), r.title], [tx('Status'), tmStatus.get(r.status) ?? r.status], [tx('Assigned to'), a ? [a.first_name, a.last_name].filter(Boolean).join(' ') : '—'],
    ...(r.due_date ? [[tx('Due'), fmtDateS(r.due_date)] as [string, ReactNode]] : []),
  ] }); }
  const cards = nums.filter((n) => recs.has(n)).slice(0, 3).map((n) => recs.get(n)!);
  const withLinks = (body: string) => body.split(REC_RE).map((part, i) => (i % 2 && recs.has(part) ? <Link key={i} href={recs.get(part)!.href} className="font-semibold text-gold underline decoration-gold/40 underline-offset-2">{part}</Link> : <Fragment key={i}>{part}</Fragment>));

  const link = (o: Record<string, string | undefined>) => { const p = new URLSearchParams(); const v = { q: searchParams.q, c: card ? undefined : cur?.id, ...o }; Object.entries(v).forEach(([k, x]) => x && p.set(k, x)); return `/app/messages?${p}`; };
  const today = day(new Date().toISOString()), yest = day(new Date(Date.now() - 86400000).toISOString());
  const dayLabel = (d: string) => (d === today ? tx('Today') : d === yest ? tx('Yesterday') : new Date(d).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' }));
  const others = ((people ?? []) as { user_id: string; name: string; title: string | null }[]).filter((p) => p.user_id !== user.id);

  // One row of the left list: a channel (or a unit without a channel, shown as a heading).
  const Row = ({ c, label, depth, icon, chevron }: { c?: Chan; label: string; depth: number; icon?: ReactNode; chevron?: boolean }) => {
    const on = !!c && c.id === cur?.id;
    const inner = (
      <>
        {chevron ? <ChevronRight size={13} className="chev shrink-0 text-muted transition" /> : <span className="w-[13px] shrink-0" />}
        {icon}
        <span className={`flex-1 truncate ${c?.unread ? 'font-semibold' : ''}`}>{label}</span>
        {c?.unread ? <span className="shrink-0 rounded-full bg-gold px-1.5 text-[11px] font-bold text-on-gold">{c.unread > 99 ? '99+' : c.unread}</span> : null}
      </>);
    const cls = `flex min-h-[34px] items-center gap-1.5 rounded-lg pe-2 text-[13.5px] ${on ? 'bg-gold/15 font-semibold' : c ? 'hover:bg-surface-2' : 'text-muted'}`;
    return c
      ? <Link href={link({ c: c.id, yeni: undefined })} aria-current={on ? 'page' : undefined} className={cls} style={{ paddingInlineStart: 6 + depth * 14 }}>{inner}</Link>
      : <span className={cls} style={{ paddingInlineStart: 6 + depth * 14 }}>{inner}</span>;
  };
  const kids = (id: string) => units.filter((u) => u.parent_id === id).sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || a.name.localeCompare(b.name, 'tr'));
  const openTrail = new Set<string>();
  for (let u = cur?.unit_id ? unitById.get(cur.unit_id) : undefined; u; u = u.parent_id ? unitById.get(u.parent_id) : undefined) openTrail.add(u.id);
  const Tree = ({ u, depth }: { u: Unit; depth: number }): ReactNode => {
    const ch = kids(u.id);
    const c = chanByUnit.get(u.id);
    const Ic = u.kind === 'branch' || u.kind === 'site' ? MapPin : u.kind === 'company' ? Building2 : Hash;
    const row = <Row c={c} label={u.name.split(' · ')[0]} depth={depth} chevron={ch.length > 0} icon={<Ic size={14} className="shrink-0 text-muted" />} />;
    if (!ch.length) return <li>{row}</li>;
    return (
      <li>
        <details open={depth === 0 || openTrail.has(u.id)} className="[&[open]>summary_.chev]:rotate-90">
          <summary className="list-none [&::-webkit-details-marker]:hidden">{row}</summary>
          <ul>{ch.map((k) => <Tree key={k.id} u={k} depth={depth + 1} />)}</ul>
        </details>
      </li>);
  };
  const groups = all.filter((c) => c.kind === 'group'), directs = all.filter((c) => c.kind === 'direct'), general = all.find((c) => c.kind === 'company');
  const found = ql ? all.filter((c) => chName(c).toLocaleLowerCase('tr-TR').includes(ql)) : [];
  const Section = ({ title, items, Ic }: { title: string; items: Chan[]; Ic: typeof Users }) => items.length ? (
    <><p className="px-2 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{title}</p>
      <ul>{items.map((c) => <li key={c.id}><Row c={c} label={chName(c)} depth={0} icon={<Ic size={14} className="shrink-0 text-muted" />} /></li>)}</ul></>) : null;

  return (
    <div className="flex h-[calc(100vh-1rem)] min-h-[480px] md:my-2 md:mr-2 md:overflow-hidden md:rounded-3xl md:border md:border-border">
      <AutoRefresh seconds={6} />
      {/* Organisation chart */}
      <aside className={`${cur || searchParams.yeni ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-e border-border bg-surface md:w-72`}>
        <div className="flex items-center gap-2 px-4 pb-2 pt-4">
          <MessageCircle size={18} className="text-gold" />
          <h1 className="flex-1 text-[17px] font-semibold">{tx('Messages')}</h1>
          <Link href="/app/messages?yeni=1" title={tx('New conversation')} aria-label={tx('New conversation')} className="grid h-8 w-8 place-items-center rounded-lg border border-border text-gold hover:bg-surface-2"><Plus size={16} /></Link>
        </div>
        <form className="px-3 pb-2"><input name="q" defaultValue={searchParams.q} placeholder={tx('Search conversations')} aria-label={tx('Search conversations')} className="w-full rounded-full border border-border bg-canvas px-3 py-1.5 text-[13px] outline-none focus:border-gold/70" /></form>
        <nav aria-label={tx('Organisation chart')} className="flex-1 overflow-y-auto px-2 pb-4">
          {ql ? (
            <ul>
              {found.map((c) => { const Ic = ICON[c.kind]; return <li key={c.id}><Row c={c} label={chName(c)} depth={0} icon={<Ic size={14} className="shrink-0 text-muted" />} /></li>; })}
              {!found.length && <li className="px-2 py-8 text-center text-[13px] text-muted">{tx('No conversations in this filter.')}</li>}
            </ul>
          ) : (
            <>
              {general && <ul><li><Row c={general} label={chName(general)} depth={0} icon={<Building2 size={14} className="shrink-0 text-gold" />} /></li></ul>}
              <p className="px-2 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{tx('Organisation chart')}</p>
              {root && <ul><Tree u={root} depth={0} /></ul>}
              {cardChats.length > 0 && <><p className="px-2 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{tx('Card conversations')}</p>
                <ul>{cardChats.map((c) => <li key={c.id}><Link href={`/app/messages?k=${c.key}`} title={c.title} aria-current={c.id === cur?.id ? 'page' : undefined} className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-2 text-[13px] ${c.id === cur?.id ? 'bg-gold/15 font-semibold' : 'hover:bg-surface-2'}`}>
                  <KanbanSquare size={14} className="shrink-0 text-muted" /><span className={`min-w-0 flex-1 truncate ${c.unread ? 'font-semibold' : ''}`}>{c.title}</span><span className="shrink-0 font-mono text-[10.5px] text-muted">{c.key}</span>
                  {c.unread ? <span className="shrink-0 rounded-full bg-gold px-1.5 text-[11px] font-bold text-on-gold">{c.unread > 99 ? '99+' : c.unread}</span> : null}</Link></li>)}</ul></>}
              <Section title={tx('Groups')} items={groups} Ic={Users} />
              <Section title={tx('Direct')} items={directs} Ic={User} />
            </>
          )}
        </nav>
      </aside>

      {/* New group / direct chat */}
      {searchParams.yeni ? (
        <section className="flex flex-1 flex-col overflow-y-auto bg-canvas p-6">
          <Link href="/app/messages" className="mb-3 text-[13px] text-gold md:hidden">← {tx('Messages')}</Link>
          <div className="grid max-w-3xl gap-6 md:grid-cols-2">
            <form action={openDirect} className="space-y-3 rounded-2xl border border-border bg-surface p-4">
              <h2 className="font-semibold">{tx('Message a person')}</h2>
              <select name="person" required className="input w-full" aria-label={tx('Person')}>
                <option value="">{tx('Choose…')}</option>
                {others.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}{p.title ? ` · ${p.title}` : ''}</option>)}
              </select>
              <button className="btn-gold">{tx('Open chat')}</button>
            </form>
            <form action={createGroup} className="space-y-3 rounded-2xl border border-border bg-surface p-4">
              <h2 className="font-semibold">{tx('New group')}</h2>
              <input name="name" required maxLength={80} placeholder={tx('Group name')} aria-label={tx('Group name')} className="input w-full" />
              <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
                {others.map((p) => <label key={p.user_id} className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="people" value={p.user_id} className="h-4 w-4 accent-gold" />{p.name}{p.title ? <span className="text-muted"> · {p.title}</span> : null}</label>)}
                {!others.length && <p className="text-[12px] text-muted">{tx('No other users in your company yet.')}</p>}
              </div>
              <button className="btn-gold">{tx('Create group')}</button>
            </form>
          </div>
          <p className="mt-4 max-w-3xl text-[12px] text-muted">{tx('Department channels are created from the organisation chart. Everyone in the company can read department channels and groups; one-to-one chats are seen only by the two people.')}</p>
        </section>
      ) : cur ? (
        <>
          <section className="flex min-w-0 flex-1 flex-col bg-canvas">
            <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-2.5">
              <Link href="/app/messages" className="text-gold md:hidden" aria-label={tx('Messages')}>←</Link>
              <span className="grid h-9 w-9 place-items-center rounded-full text-[#111]" style={{ background: `hsl(${hue(cur.name)} 55% 80%)` }}>{(() => { const Ic = card ? KanbanSquare : ICON[cur.kind]; return <Ic size={16} />; })()}</span>
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold">{chName(cur)}</p>
                <p className="truncate text-[11.5px] text-muted">{card ? tx('Card conversation: what is written here is also on the card') : trail.length ? trail.join(' › ') : cur.kind === 'company' ? tx('Company-wide channel') : cur.kind === 'group' ? tx('Group') : tx('One-to-one chat')}</p>
              </div>
            </header>
            <div id="msg-scroll" className="flex-1 overflow-y-auto px-3 py-4 md:px-8">
              {msgs.map((m, i) => {
                const d = day(m.created_at), prev = msgs[i - 1];
                const head = !prev || prev.author?.name !== m.author?.name || day(prev.created_at) !== d || Date.parse(m.created_at) - Date.parse(prev.created_at) > 10 * 60_000;
                return (
                  <div key={m.id}>
                    {(!prev || day(prev.created_at) !== d) && <p className="my-3 text-center"><span className="rounded-full bg-surface-2 px-3 py-0.5 text-[11px] text-muted">{dayLabel(d)}</span></p>}
                    <div className={`group flex gap-2 ${m.mine ? 'flex-row-reverse' : ''} ${head ? 'mt-3' : 'mt-0.5'}`}>
                      {!m.mine && (head ? <span title={m.author?.name} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-bold text-[#111]" style={{ background: `hsl(${hue(m.author?.name ?? '')} 60% 80%)` }}>{initials(m.author?.name)}</span> : <span className="w-8 shrink-0" />)}
                      <div className={`max-w-[78%] rounded-2xl border px-3 py-1.5 ${m.mine ? 'rounded-se-md border-gold/60 bg-gold/90 text-on-gold' : 'rounded-ss-md border-border bg-surface'}`}>
                        {head && !m.mine && <p className="text-[12px] font-semibold" style={{ color: `hsl(${hue(m.author?.name ?? '')} 55% 40%)` }}>{m.author?.name ?? tx('Unknown')}{m.author?.title ? <span className="font-normal text-muted"> · {m.author.title}</span> : null}</p>}
                        <p className="whitespace-pre-wrap break-words text-[14px] leading-snug">{withLinks(m.body)}</p>
                        <p className={`mt-0.5 text-end text-[10px] ${m.mine ? 'text-on-gold/70' : 'text-muted'}`}>{m.edited_at ? `${tx('edited')} · ` : ''}{fmtTime(m.created_at)}</p>
                      </div>
                      {!card && !profile.read_only && <span className="flex items-center gap-1.5 self-center opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
                        {!made.has(m.id) && <Link href={`/app/tasks/new?msg=${m.id}`} title={tx('Make a card')} aria-label={tx('Make a card')} className="text-muted hover:text-gold"><KanbanSquare size={14} /></Link>}
                        <form action={messageToTodo}><input type="hidden" name="id" value={m.id} /><button title={tx('Add to my to-dos')} aria-label={tx('Add to my to-dos')} className="text-muted hover:text-gold"><ListChecks size={14} /></button></form>
                      </span>}
                      {made.has(m.id) && <Link href={`/app/tasks/i/${made.get(m.id)}`} className="pill self-center font-mono text-[11px] text-gold">{made.get(m.id)}</Link>}
                      {m.mine && !card && <form action={deleteMessage} className="self-center opacity-0 transition group-hover:opacity-100"><input type="hidden" name="id" value={m.id} /><DeleteButton what={m.body} hint={tx('Delete')} label={tx('Delete')} className="text-muted hover:text-danger"><Trash2 size={13} /></DeleteButton></form>}
                    </div>
                  </div>);
              })}
              {!msgs.length && <p className="py-16 text-center text-[13px] text-muted">{tx('No messages yet. Write the first one.')}</p>}
            </div>
            <StickBottom id="msg-scroll" n={msgs.length} />
            <Composer channel={cur.id} card={card?.key} cards={(myQ.data ?? []) as { key: string; title: string }[]} readOnly={!!profile.read_only} />
          </section>

          {/* Team of the unit and the records the conversation talks about */}
          {(team?.length || cards.length) ? (
            <aside className="hidden w-80 shrink-0 flex-col overflow-y-auto border-s border-border bg-surface xl:flex">
              {team?.length ? (
                <div className="px-5 pb-2 pt-4">
                  <p className="pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{tx('Team')}</p>
                  <ul className="space-y-2.5">
                    {team.map((e) => { const n = `${e.first_name} ${e.last_name}`; return (
                      <li key={e.id} className="flex items-center gap-2.5">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-bold text-[#111]" style={{ background: `hsl(${hue(n)} 60% 80%)` }}>{initials(n)}</span>
                        <span className="min-w-0"><span className="block truncate text-[13px] font-semibold">{n}</span><span className="block truncate text-[11.5px] text-muted">{e.title ?? ''}{e.position_code ? ` · ${e.position_code}` : ''}</span></span>
                      </li>); })}
                  </ul>
                </div>) : null}
              {cards.map((r) => (
                <div key={r.number} className="border-t border-border px-5 py-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{r.kind === 'mr' ? tx('Linked material request') : r.kind === 'po' ? tx('Linked purchase order') : r.kind === 'card' ? tx('Linked card') : tx('Linked nonconformity')}</p>
                  <p className="mt-1 break-all font-mono text-[14px] font-bold">{r.number}</p>
                  <dl className="mt-2 text-[12.5px]">
                    {r.rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-border py-1.5 last:border-0"><dt className="shrink-0 text-muted">{k}</dt><dd className="text-end font-semibold">{v}</dd></div>)}
                  </dl>
                  <Link href={r.href} className="btn-gold mt-3 block w-full text-center">{tx('Open record')}</Link>
                </div>))}
            </aside>) : null}
        </>
      ) : (
        <section className="hidden flex-1 place-items-center bg-canvas text-[13px] text-muted md:grid">{tx('Choose a conversation.')}</section>
      )}
    </div>
  );
}
