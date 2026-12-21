import Link from 'next/link';
import { Hash, Users, User, Building2, Plus, MessageCircle, Trash2 } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { tx, L, uiLocale } from '@/lib/tx';
import { fmtTime } from '@/lib/format';
import AutoRefresh from '@/components/AutoRefresh';
import Composer, { StickBottom } from './Composer';
import { createGroup, openDirect, deleteMessage } from './actions';

export const dynamic = 'force-dynamic';

type Author = { name?: string; title?: string | null; code?: string | null } | null;
type Chan = { id: string; kind: 'company' | 'unit' | 'group' | 'direct'; code: string | null; name: string; last_at: string; unread: number; last_body: string | null; last_author: Author };
type Msg = { id: string; body: string; created_at: string; edited_at: string | null; source: string; mine: boolean; author: Author };

const TABS = L<[string, string, Chan['kind'][] | null][]>([['all', 'All', null], ['units', 'Departments', ['company', 'unit']], ['groups', 'Groups', ['group']], ['direct', 'Direct', ['direct']]]);
const ICON = { company: Building2, unit: Hash, group: Users, direct: User } as const;
const HUES = [24, 48, 140, 170, 200, 230, 260, 290, 320, 350];
const hue = (s: string) => HUES[Math.abs(Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)) % HUES.length];
const initials = (n?: string) => (n ?? '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0]).join('').toLocaleUpperCase('tr-TR') || '?';
const day = (d: string) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

/** Company messenger: department channels, groups and one-to-one chats, side by side like a desktop chat app. */
export default async function Messages({ searchParams }: { searchParams: { c?: string; t?: string; q?: string; yeni?: string } }) {
  const { supabase, user, profile } = await requireActive();
  await supabase.rpc('msg_ensure_channels');
  const { data: inbox } = await supabase.rpc('msg_inbox');
  const all = (inbox ?? []) as Chan[];
  const chName = (c: Chan) => (c.code === 'general' ? tx('General') : c.name);
  const tab = TABS.find(([k]) => k === searchParams.t) ?? TABS[0];
  const ql = (searchParams.q ?? '').trim().toLocaleLowerCase('tr-TR');
  const list = all.filter((c) => (!tab[2] || tab[2].includes(c.kind)) && (!ql || chName(c).toLocaleLowerCase('tr-TR').includes(ql)));
  const cur = all.find((c) => c.id === searchParams.c) ?? (searchParams.yeni ? undefined : all[0]);
  const [{ data: rows }, { data: people }] = await Promise.all([
    cur ? supabase.rpc('msg_thread', { p_channel: cur.id, p_limit: 200 }) : Promise.resolve({ data: [] }),
    searchParams.yeni ? supabase.rpc('msg_people') : Promise.resolve({ data: [] }),
  ]);
  const msgs = ((rows ?? []) as Msg[]).slice().reverse();
  if (cur && !profile.read_only) await supabase.from('msg_reads').upsert({ user_id: user.id, channel_id: cur.id, read_at: new Date().toISOString() }, { onConflict: 'user_id,channel_id' });
  const link = (o: Record<string, string | undefined>) => { const p = new URLSearchParams(); const v = { t: searchParams.t, q: searchParams.q, c: cur?.id, ...o }; Object.entries(v).forEach(([k, x]) => x && p.set(k, x)); return `/app/messages?${p}`; };
  const today = day(new Date().toISOString()), yest = day(new Date(Date.now() - 86400000).toISOString());
  const dayLabel = (d: string) => (d === today ? tx('Today') : d === yest ? tx('Yesterday') : new Date(d).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' }));
  const others = ((people ?? []) as { user_id: string; name: string; title: string | null }[]).filter((p) => p.user_id !== user.id);

  return (
    <div className="flex h-[calc(100vh-1rem)] min-h-[480px] md:my-2 md:mr-2 md:overflow-hidden md:rounded-[26px] md:border md:border-border">
      <AutoRefresh seconds={6} />
      {/* Channel list */}
      <aside className={`${cur || searchParams.yeni ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-e border-border bg-surface md:w-80`}>
        <div className="flex items-center gap-2 px-4 pb-2 pt-4">
          <MessageCircle size={18} className="text-gold" />
          <h1 className="flex-1 text-[17px] font-semibold">{tx('Messages')}</h1>
          <Link href="/app/messages?yeni=1" title={tx('New conversation')} aria-label={tx('New conversation')} className="grid h-8 w-8 place-items-center rounded-full border border-border text-gold hover:bg-surface-2"><Plus size={16} /></Link>
        </div>
        <form className="px-3 pb-2"><input type="hidden" name="t" value={tab[0]} /><input name="q" defaultValue={searchParams.q} placeholder={tx('Search conversations')} aria-label={tx('Search conversations')} className="w-full rounded-full border border-border bg-canvas px-3 py-1.5 text-[13px] outline-none focus:border-gold/70" /></form>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
          {TABS.map(([k, l]) => <Link key={k} href={`/app/messages?t=${k}`} className={`shrink-0 rounded-full px-3 py-1 text-[12px] ${tab[0] === k ? 'bg-ink text-canvas' : 'bg-surface-2 hover:bg-border'}`}>{l}</Link>)}
        </nav>
        <ul className="flex-1 overflow-y-auto">
          {list.map((c) => {
            const Ic = ICON[c.kind];
            const on = c.id === cur?.id;
            return (
              <li key={c.id}>
                <Link href={link({ c: c.id, yeni: undefined })} className={`flex items-center gap-3 px-3 py-2.5 ${on ? 'bg-gold/15' : 'hover:bg-surface-2'}`}>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#111]" style={{ background: `hsl(${hue(c.name)} 55% 70%)` }}><Ic size={17} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2"><span className={`flex-1 truncate text-[14px] ${c.unread ? 'font-semibold' : ''}`}>{chName(c)}</span><span className="shrink-0 text-[11px] text-muted">{c.last_body ? (day(c.last_at) === today ? fmtTime(c.last_at) : new Date(c.last_at).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' })) : ''}</span></span>
                    <span className="flex items-center gap-2"><span className="flex-1 truncate text-[12.5px] text-muted">{c.last_body ? `${c.last_author?.name ? `${c.last_author.name}: ` : ''}${c.last_body}` : tx('No messages yet')}</span>{c.unread ? <span className="shrink-0 rounded-full bg-gold px-1.5 text-[11px] font-bold text-on-gold">{c.unread > 99 ? '99+' : c.unread}</span> : null}</span>
                  </span>
                </Link>
              </li>);
          })}
          {!list.length && <li className="px-4 py-10 text-center text-[13px] text-muted">{tx('No conversations in this filter.')}</li>}
        </ul>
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
        <section className="flex min-w-0 flex-1 flex-col bg-canvas">
          <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-2.5">
            <Link href={`/app/messages?t=${tab[0]}`} className="text-gold md:hidden" aria-label={tx('Messages')}>←</Link>
            <span className="grid h-9 w-9 place-items-center rounded-full text-[#111]" style={{ background: `hsl(${hue(cur.name)} 55% 70%)` }}>{(() => { const Ic = ICON[cur.kind]; return <Ic size={16} />; })()}</span>
            <div className="min-w-0"><p className="truncate text-[15px] font-semibold">{chName(cur)}</p><p className="text-[11px] text-muted">{cur.kind === 'company' ? tx('Company-wide channel') : cur.kind === 'unit' ? tx('Department channel') : cur.kind === 'group' ? tx('Group') : tx('One-to-one chat')}</p></div>
          </header>
          <div id="msg-scroll" className="flex-1 overflow-y-auto px-3 py-4 md:px-8">
            {msgs.map((m, i) => {
              const d = day(m.created_at), prev = msgs[i - 1];
              const head = !prev || prev.author?.name !== m.author?.name || day(prev.created_at) !== d || Date.parse(m.created_at) - Date.parse(prev.created_at) > 10 * 60_000;
              return (
                <div key={m.id}>
                  {(!prev || day(prev.created_at) !== d) && <p className="my-3 text-center"><span className="rounded-full bg-surface-2 px-3 py-0.5 text-[11px] text-muted">{dayLabel(d)}</span></p>}
                  <div className={`group flex gap-2 ${m.mine ? 'flex-row-reverse' : ''} ${head ? 'mt-3' : 'mt-0.5'}`}>
                    {!m.mine && (head ? <span title={m.author?.name} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-bold text-[#111]" style={{ background: `hsl(${hue(m.author?.name ?? '')} 60% 72%)` }}>{initials(m.author?.name)}</span> : <span className="w-8 shrink-0" />)}
                    <div className={`max-w-[78%] rounded-2xl px-3 py-1.5 shadow-sm ${m.mine ? 'rounded-se-md bg-gold/90 text-on-gold' : 'rounded-ss-md bg-surface'}`}>
                      {head && !m.mine && <p className="text-[12px] font-semibold" style={{ color: `hsl(${hue(m.author?.name ?? '')} 55% 45%)` }}>{m.author?.name ?? tx('Unknown')}{m.author?.title ? <span className="font-normal text-muted"> · {m.author.title}{m.author.code ? ` (${m.author.code})` : ''}</span> : null}</p>}
                      <p className="whitespace-pre-wrap break-words text-[14px] leading-snug">{m.body}</p>
                      <p className={`mt-0.5 text-end text-[10px] ${m.mine ? 'text-on-gold/70' : 'text-muted'}`}>{m.edited_at ? `${tx('edited')} · ` : ''}{fmtTime(m.created_at)}</p>
                    </div>
                    {m.mine && <form action={deleteMessage} className="self-center opacity-0 transition group-hover:opacity-100"><input type="hidden" name="id" value={m.id} /><button title={tx('Delete')} aria-label={tx('Delete')} className="text-muted hover:text-danger"><Trash2 size={13} /></button></form>}
                  </div>
                </div>);
            })}
            {!msgs.length && <p className="py-16 text-center text-[13px] text-muted">{tx('No messages yet. Write the first one.')}</p>}
          </div>
          <StickBottom id="msg-scroll" n={msgs.length} />
          <Composer channel={cur.id} readOnly={!!profile.read_only} />
        </section>
      ) : (
        <section className="hidden flex-1 place-items-center bg-canvas text-[13px] text-muted md:grid">{tx('Choose a conversation.')}</section>
      )}
    </div>
  );
}
