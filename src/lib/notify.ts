import type { SupabaseClient } from '@supabase/supabase-js';
import { sendMail } from '@/lib/mail';
import { sevLabel, stageLabel } from '@/lib/ncr';
import { pushToUser, pushReady } from '@/lib/push';
import { ncrReplyTo } from '@/lib/inbound';
import { createAdminClient } from '@/lib/supabase/server';

// NCR bildirimleri: uygulama içi kayıt her zaman; e-posta ve anlık (web push) olay kuralı + kişisel tercih + sessiz saat ile.
// Sessiz saatte bekleyen e-posta ve anlık bildirimler cron ile (saatte bir) gönderilir. Kritik NCR beklemez.

export type Ev = 'assigned' | 'mention' | 'entry' | 'stage' | 'pending' | 'due' | 'overdue' | 'approval' | 'closed';
export const CATEGORY: Record<Ev, 'assigned' | 'mention' | 'due' | 'follow'> = {
  assigned: 'assigned', pending: 'assigned', approval: 'assigned', mention: 'mention', due: 'due', overdue: 'due', entry: 'follow', stage: 'follow', closed: 'follow',
};
export const PREF_CATS: { key: 'assigned' | 'mention' | 'due' | 'follow' | 'team'; label: string; desc: string; email: boolean; push: boolean }[] = [
  { key: 'assigned', label: 'Bana atananlar', desc: 'NCR açıldı, atandı, sizde bekleyen iş, kapanış onayı', email: true, push: true },
  { key: 'mention', label: 'Bahsedilmeler (@)', desc: 'Sohbette adınız geçince', email: true, push: true },
  { key: 'due', label: 'Termin ve gecikme', desc: '2 gün kala, 1 gün kala, geciktiğinde', email: true, push: true },
  { key: 'follow', label: 'Takip ettiklerim', desc: 'Yeni giriş, aşama değişikliği, kapanış', email: false, push: false },
  { key: 'team', label: 'Ekibimin NCR’ları', desc: 'Ekibe atanan ama size atanmamış', email: false, push: false },
];
/** Gecikme eskalasyonu (gün). Kritik NCR'da süreler yarıya iner (yukarı yuvarlanır). */
export const ESCALATION: { days: number; label: string; to: string }[] = [
  { days: 0, label: 'Termin günü', to: 'Sorumlu kişi / ekip' },
  { days: 1, label: '+1 gün', to: 'Ekip lideri (izindeyse vekil)' },
  { days: 3, label: '+3 gün', to: 'Projenin Kalite ekibi lideri' },
  { days: 7, label: '+7 gün', to: 'Projenin Proje yönetimi ekibi lideri + merkez Kalite lideri' },
];
export const escDays = (d: number, critical: boolean) => (critical ? Math.ceil(d / 2) : d);

const site = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const nowHM = () => new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hour12: false });
export function inQuiet(st?: { quiet_on: boolean; quiet_from: string; quiet_to: string } | null) {
  if (!st || !st.quiet_on) return false;
  const n = nowHM(), f = st.quiet_from.slice(0, 5), t = st.quiet_to.slice(0, 5);
  return f <= t ? n >= f && n < t : n >= f || n < t;
}
const esc = (x: any) => String(x ?? '').replace(/[<&>"]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' } as any)[c]);

export function ncrMail(o: { title: string; intro: string; n: any; expected?: string; link: string; reply?: boolean }) {
  const row = (k: string, v: string) => `<tr><td style="padding:5px 0;color:#5B6472;width:130px;font-size:13px">${k}</td><td style="padding:5px 0;font-size:14px;color:#14171C">${esc(v)}</td></tr>`;
  const crit = o.n?.severity === 'critical';
  return `<!doctype html><html><body style="margin:0;background:#EEF0F3;font-family:Arial,sans-serif"><div style="max-width:600px;margin:0 auto;padding:24px">
<div style="background:#fff;border:1px solid #D6DAE0;border-radius:14px;overflow:hidden">
<div style="background:#0E1219;padding:16px 24px;font-family:Menlo,monospace;letter-spacing:.18em;color:#C9AB76">ImeceOS</div>
<div style="padding:24px">${crit ? '<span style="display:inline-block;border:1px solid #B33434;color:#B33434;border-radius:99px;padding:2px 10px;font-size:12px;font-weight:bold">Kritik</span>' : ''}
<h1 style="font-size:20px;line-height:1.3;color:#14171C;margin:12px 0">${esc(o.title)}</h1><p style="font-size:15px;line-height:1.5;color:#374151;margin:0 0 12px">${esc(o.intro)}</p>
${o.n ? `<table style="border-collapse:collapse">${row('NCR no', o.n?.number ?? '')}${row('Başlık', o.n?.title ?? '')}${row('Lokasyon', o.n?.location ?? '')}${row('Önem', sevLabel(o.n?.severity))}${row('Aşama', stageLabel(o.n?.status ?? ''))}${o.n?.due_date ? row('Termin', o.n.due_date) : ''}${o.expected ? row('Sizden beklenen', o.expected) : ''}</table>` : ''}
<p style="margin:20px 0 0"><a href="${o.link}" style="background:#83652E;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px;display:inline-block">${o.n ? 'NCR’ı aç' : 'Kaydı aç'}</a></p></div></div>
${o.reply ? '<p style="font-size:13px;color:#374151;text-align:center;margin:14px 0 4px">Bu e-postayı <b>yanıtlayarak</b> NCR sohbetine yazabilirsiniz; ekler de sohbete eklenir.</p>' : ''}<p style="font-size:12px;color:#5B6472;text-align:center">Bu bildirimi ${o.n ? 'NCR sürecindeki' : 'bu kayıttaki'} rolünüz için aldınız. <a href="${site()}/app/account/notifications" style="color:#83652E">Bildirim tercihleri</a></p></div></body></html>`;
}

export type Msg = {
  event: Ev; userIds: string[]; title: string; body?: string; ncr?: any; link?: string; critical?: boolean;
  dedupe?: (uid: string) => string; actorId?: string; viaTeam?: Set<string>; expected?: string;
};

/** Alıcı başına bildirim kaydı açar; e-postayı hemen gönderir ya da sessiz saat bitince cron'a bırakır. */
export async function notify(s: SupabaseClient, m: Msg) {
  const ids = Array.from(new Set(m.userIds.filter(Boolean))).filter((u) => u !== m.actorId);
  if (!ids.length) return 0;
  const [{ data: rule }, { data: prefs }, { data: sets }, { data: profs }] = await Promise.all([
    s.from('notify_rules').select('email, push').eq('event', m.event).maybeSingle(),
    s.from('notify_prefs').select('*').in('user_id', ids),
    s.from('notify_settings').select('*').in('user_id', ids),
    s.from('profiles').select('id, email, status').in('id', ids),
  ]);
  const critical = !!m.critical || m.ncr?.severity === 'critical';
  const link = m.link ?? (m.ncr ? `/app/site/ncr/${m.ncr.id}` : '/app/notifications');
  const quiet = new Map(ids.map((u) => [u, inQuiet(sets?.find((x) => x.user_id === u))]));
  const rows = ids.filter((u) => profs?.find((p) => p.id === u)?.status === 'active').map((uid) => {
    const cat = m.viaTeam?.has(uid) && CATEGORY[m.event] === 'assigned' ? 'team' : CATEGORY[m.event];
    const pc = PREF_CATS.find((c) => c.key === cat)!;
    const pref = prefs?.find((p) => p.user_id === uid && p.category === cat);
    const wanted = (rule?.email ?? true) && (pref ? pref.email : pc.email);
    const email = critical && m.event === 'assigned' ? true : wanted;
    const now = email && (critical || !quiet.get(uid));
    const push = (critical && m.event === 'assigned') || ((rule?.push ?? false) && (pref ? pref.push : pc.push));
    return { user_id: uid, event: m.event, title: m.title, body: m.body ?? null, link, ncr_id: m.ncr?.id ?? null, critical, dedupe_key: m.dedupe?.(uid) ?? null, email_wanted: email, emailed_at: now ? new Date().toISOString() : null, push_wanted: push };
  });
  if (!rows.length) return 0;
  // The notification rows belong to other people, whom the sender cannot read back under RLS: write with the server key when present.
  // The server key skips the wall's org stamp, so the sender's organisation is written explicitly.
  let writer: SupabaseClient = s;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { data: org } = await s.rpc('current_org');
    const a = createAdminClient();
    if (org && a) { writer = a; for (const r of rows as any[]) r.org_id = r.org_id ?? org; }
  }
  const { data: ins } = await writer.from('notifications').upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('id, user_id, emailed_at, push_wanted');
  const admin = pushReady() ? createAdminClient() : null;
  for (const r of ins ?? []) {
    if (r.emailed_at) {
      const to = profs?.find((p) => p.id === r.user_id)?.email;
      const replyTo = ncrReplyTo(m.ncr?.id, r.user_id);
      if (to) await sendMail(to, `${critical ? '[Kritik] ' : ''}${m.title}`, ncrMail({ title: m.title, intro: m.body ?? '', n: m.ncr, expected: m.expected, link: site() + link, reply: !!replyTo }), { replyTo });
    }
    if (admin && r.push_wanted && (critical || !quiet.get(r.user_id))) {
      await pushToUser(r.user_id, { id: r.id, title: `${critical ? '⚠ ' : ''}${m.title}`, body: m.body ?? '', url: link, tag: m.ncr?.id ? `ncr-${m.ncr.id}` : undefined, critical }, admin);
      await admin.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', r.id);
    }
  }
  return ins?.length ?? 0;
}

// ───────── Alıcılar ─────────
const todayStr = () => today();
/** Ekip üyeleri. mode 'route': ekibin yönlendirme kuralı (lider önce → lider + geçerli vekil). */
export async function teamUsers(s: SupabaseClient, codes: string[], mode: 'all' | 'route' | 'lead' = 'route') {
  if (!codes.length) return [] as string[];
  const [{ data: teams }, { data: mem }] = await Promise.all([
    s.from('teams').select('code, route_mode').in('code', codes),
    s.from('team_members').select('team_code, user_id, role, deputy_until').in('team_code', codes),
  ]);
  const out: string[] = [];
  for (const t of teams ?? []) {
    const ms = (mem ?? []).filter((x) => x.team_code === t.code);
    const lead = ms.filter((x) => x.role === 'lead' || (x.role === 'deputy' && (!x.deputy_until || x.deputy_until >= todayStr())));
    const pick = mode === 'all' ? ms : mode === 'lead' || t.route_mode === 'lead_first' ? (lead.length ? lead : ms) : ms;
    out.push(...pick.map((x) => x.user_id));
  }
  return Array.from(new Set(out));
}
/** NCR sorumlularını kişiye çevirir: kişi, ekip (yönlendirme kuralıyla), firma (şirket adı eşleşen kullanıcılar). */
export async function assigneeUsers(s: SupabaseClient, ncrId: string, roles: string[] = ['responsible']) {
  const { data: asg } = await s.from('ncr_assignees').select('kind, ref, role').eq('ncr_id', ncrId).in('role', roles);
  const users = (asg ?? []).filter((a) => a.kind === 'user').map((a) => a.ref);
  const teamCodes = (asg ?? []).filter((a) => a.kind === 'team').map((a) => a.ref);
  const viaTeam = new Set(await teamUsers(s, teamCodes));
  const vend = (asg ?? []).filter((a) => a.kind === 'vendor').map((a) => a.ref);
  let vendUsers: string[] = [];
  if (vend.length) {
    const { data: vs } = await s.from('vendors').select('name').in('id', vend);
    for (const v of vs ?? []) {
      const { data: ps } = await s.from('profiles').select('id').eq('status', 'active').ilike('company', v.name);
      vendUsers.push(...(ps ?? []).map((p) => p.id));
    }
  }
  users.forEach((u) => viaTeam.delete(u));
  return { ids: Array.from(new Set([...users, ...viaTeam, ...vendUsers])), viaTeam, teamCodes };
}
export async function followerUsers(s: SupabaseClient, ncrId: string) {
  const [{ data: n }, { data: e }, { data: w }] = await Promise.all([
    s.from('ncr').select('created_by').eq('id', ncrId).single(),
    s.from('ncr_entries').select('created_by').eq('ncr_id', ncrId).neq('kind', 'system'),
    s.from('ncr_assignees').select('ref').eq('ncr_id', ncrId).eq('kind', 'user').eq('role', 'watcher'),
  ]);
  return Array.from(new Set([n?.created_by, ...(e ?? []).map((x) => x.created_by), ...(w ?? []).map((x) => x.ref)].filter(Boolean))) as string[];
}
/** Sırayla ata: ekipte açık NCR'ı en az olan üye. */
export async function roundRobinPick(s: SupabaseClient, teamCode: string) {
  const { data: mem } = await s.from('team_members').select('user_id').eq('team_code', teamCode).in('role', ['lead', 'member']);
  if (!mem?.length) return null;
  const { data: open } = await s.from('ncr_assignees').select('ref, ncr!inner(status)').eq('kind', 'user').in('ref', mem.map((m) => m.user_id)).not('ncr.status', 'in', '(closed,void)');
  const load = new Map(mem.map((m) => [m.user_id, 0]));
  (open ?? []).forEach((o: any) => load.set(o.ref, (load.get(o.ref) ?? 0) + 1));
  return Array.from(load.entries()).sort((a, b) => a[1] - b[1])[0][0];
}
