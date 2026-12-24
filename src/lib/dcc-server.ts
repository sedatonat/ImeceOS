import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { requireActive, displayName } from '@/lib/session';
import { loadEff, type Act } from '@/lib/perms';
import { fail } from '@/lib/fail';
import { sendMail } from '@/lib/mail';
import { inQuiet, teamUsers } from '@/lib/notify';
import { pad } from '@/lib/dcc';
import { tx } from './tx';

// DCC server helpers: the user's company, recipient resolution, numbering, notification.

export type Org = { id: string; code: string; name: string; kind: string; is_home: boolean; vendor_id: string | null };
export type Ctx = Awaited<ReturnType<typeof requireActive>> & { org: Org; role: string };

/** The user's company: their membership if any, otherwise the home company (its record is created on first use). */
export async function myOrg(s: SupabaseClient, userId: string): Promise<{ org: Org; role: string }> {
  const { data: m } = await s.from('dc_org_members').select('role, dc_orgs(id, code, name, kind, is_home, vendor_id)').eq('user_id', userId).maybeSingle();
  if (m?.dc_orgs) return { org: m.dc_orgs as any, role: m.role };
  let { data: h } = await s.from('dc_orgs').select('id, code, name, kind, is_home, vendor_id').eq('is_home', true).maybeSingle();
  if (!h) { await s.rpc('dc_ensure_home'); ({ data: h } = await s.from('dc_orgs').select('id, code, name, kind, is_home, vendor_id').eq('is_home', true).maybeSingle()); }
  if (!h) throw new Error(tx('Could not read the DCC home company record: supabase/migrations/0022_dcc.sql may not have been run.'));
  return { org: h as any, role: 'member' };
}

/** Selected project (Aconex project picker; cookie). Empty = all projects. */
export const curProject = () => cookies().get('dcc_p')?.value ?? '';

/** Document event log. */
export async function docEvent(s: SupabaseClient, rows: { document_id: string; revision_id?: string | null; event: string; detail?: string | null; org_id?: string | null }[]) {
  if (rows.length) await s.from('dc_doc_events').insert(rows.map((r) => ({ ...r, revision_id: r.revision_id ?? null, detail: r.detail ?? null })));
}

/** Page context: session + company. */
export async function dccPage() {
  const c = await requireActive();
  const o = await myOrg(c.supabase, c.user.id);
  return { ...c, ...o };
}
/** Action context: with permission check. */
export async function dccAct(mod: string, act: Act): Promise<Ctx> {
  const c = await requireActive();
  const eff = await loadEff(c.supabase, c.user.id, c.profile.role);
  if (!eff.can(mod, act)) fail(tx('You do not have permission for this action.'));
  const o = await myOrg(c.supabase, c.user.id);
  return { ...c, ...o };
}
export const who = (c: Ctx) => displayName(c.profile);

/** Next number per company + project + type. */
export async function nextNo(s: SupabaseClient, project: string, org: Org, code: string, width = 6) {
  const { data, error } = await s.rpc('dc_next', { p_project: project, p_org: org.id, p_code: code });
  if (error) fail(error.message);
  return `${org.code}-${code}-${pad(Number(data), width)}`;
}

/** User → company map (users without membership belong to the home company). */
export async function orgOfUsers(s: SupabaseClient, ids: string[]) {
  const map = new Map<string, string>();
  if (!ids.length) return map;
  const [{ data: mem }, { data: home }] = await Promise.all([
    s.from('dc_org_members').select('user_id, org_id').in('user_id', ids),
    s.from('dc_orgs').select('id').eq('is_home', true).maybeSingle(),
  ]);
  (mem ?? []).forEach((m) => map.set(m.user_id, m.org_id));
  ids.forEach((u) => { if (!map.has(u) && home) map.set(u, home.id); });
  return map;
}

/** People who receive a company's mail: document controllers / admins, otherwise all members. Admins if the home company has no members. */
export async function orgUsers(s: SupabaseClient, orgId: string, all = false) {
  const { data: mem } = await s.from('dc_org_members').select('user_id, role, profiles!inner(status)').eq('org_id', orgId).eq('profiles.status', 'active');
  const ms = mem ?? [];
  const lead = ms.filter((m) => m.role !== 'member');
  if (ms.length) return (all || !lead.length ? ms : lead).map((m) => m.user_id);
  const { data: o } = await s.from('dc_orgs').select('is_home').eq('id', orgId).maybeSingle();
  if (!o?.is_home) return [];
  const { data: adm } = await s.from('profiles').select('id').eq('status', 'active').eq('role', 'admin');
  return (adm ?? []).map((p) => p.id);
}

/** Users of all companies on the project (announcement). Includes active users without membership in the home company. */
export async function projectUsers(s: SupabaseClient, projectId: string) {
  const { data: po } = await s.from('dc_project_orgs').select('org_id').eq('project_id', projectId);
  const orgIds = (po ?? []).map((x) => x.org_id);
  const { data: mem } = orgIds.length ? await s.from('dc_org_members').select('user_id').in('org_id', orgIds) : { data: [] as any[] };
  const { data: allMem } = await s.from('dc_org_members').select('user_id');
  const taken = new Set((allMem ?? []).map((m) => m.user_id));
  const { data: free } = await s.from('profiles').select('id').eq('status', 'active');
  return Array.from(new Set([...(mem ?? []).map((m: any) => m.user_id), ...(free ?? []).filter((p) => !taken.has(p.id)).map((p) => p.id)]));
}

/** Turns picker values into people: u:<user> · o:<company> · t:<team>. */
export async function expand(s: SupabaseClient, vals: string[]) {
  const out = new Map<string, string>(); // user → via label
  for (const v of vals) {
    const [k, ref] = [v.slice(0, 1), v.slice(2)];
    if (!ref) continue;
    if (k === 'u') out.set(ref, out.get(ref) ?? '');
    if (k === 'o') { const { data: o } = await s.from('dc_orgs').select('name').eq('id', ref).maybeSingle(); for (const u of await orgUsers(s, ref)) if (!out.has(u)) out.set(u, o?.name ?? tx('Company')); }
    if (k === 't') { const { data: t } = await s.from('teams').select('name').eq('code', ref).maybeSingle(); for (const u of await teamUsers(s, [ref], 'all')) if (!out.has(u)) out.set(u, t?.name ?? ref); }
  }
  return out;
}

/** Gives the names of the companies among the participants of a step: shown where nobody of them uses the system. */
export async function companyNames(s: SupabaseClient) {
  const { data } = await s.from('dc_orgs').select('id, name').order('name');
  return (vals?: string[] | null) => (data ?? []).filter((o) => vals?.includes(`o:${o.id}`)).map((o) => o.name).join(', ');
}

/** Picker options: people (with company), companies, teams. */
export async function pickerOptions(s: SupabaseClient, projectId?: string | null) {
  const [{ data: profs }, { data: orgs }, { data: mem }, { data: teams }, { data: po }] = await Promise.all([
    s.from('profiles').select('id, first_name, last_name, email, title').eq('status', 'active').order('first_name').limit(2000),
    s.from('dc_orgs').select('id, code, name, kind, is_home').eq('is_active', true).order('name'),
    s.from('dc_org_members').select('user_id, org_id, role'),
    s.from('teams').select('code, name').eq('is_active', true).order('name'),
    projectId ? s.from('dc_project_orgs').select('org_id').eq('project_id', projectId) : Promise.resolve({ data: null as any }),
  ]);
  const home = (orgs ?? []).find((o) => o.is_home);
  const orgName = (id?: string) => (orgs ?? []).find((o) => o.id === id)?.name ?? '';
  const inProject = (id: string) => !po || !po.length || po.some((x: any) => x.org_id === id) || id === home?.id;
  const users = (profs ?? []).map((p) => {
    const m = (mem ?? []).find((x) => x.user_id === p.id);
    const oid = m?.org_id ?? home?.id;
    return { v: `u:${p.id}`, label: displayName(p), sub: [orgName(oid), m?.role === 'controller' ? tx('Document control') : p.title].filter(Boolean).join(' · '), group: tx('Persons'), org: oid };
  }).filter((u) => !u.org || inProject(u.org));
  return [
    ...(orgs ?? []).filter((o) => inProject(o.id)).map((o) => ({ v: `o:${o.id}`, label: o.name, sub: `${tx('Company')} · ${o.code}`, group: tx('Companies') })),
    ...users,
    ...(teams ?? []).map((t) => ({ v: `t:${t.code}`, label: t.name, sub: `${tx('Team')} · ${t.code}`, group: tx('Teams') })),
  ];
}
export type PickOpt = Awaited<ReturnType<typeof pickerOptions>>[number];

// ───────── Notification ─────────
const site = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
const esc = (x: any) => String(x ?? '').replace(/[<&>"]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' } as any)[c]);
export function dccMailHtml(o: { title: string; intro: string; rows: [string, string][]; link: string; button?: string }) {
  const row = ([k, v]: [string, string]) => `<tr><td style="padding:5px 0;color:#5B6472;width:140px;font-size:13px">${esc(k)}</td><td style="padding:5px 0;font-size:14px;color:#14171C">${esc(v)}</td></tr>`;
  return `<!doctype html><html><body style="margin:0;background:#EEF0F3;font-family:Arial,sans-serif"><div style="max-width:600px;margin:0 auto;padding:24px">
<div style="background:#fff;border:1px solid #D6DAE0;border-radius:14px;overflow:hidden">
<div style="background:#0E1219;padding:16px 24px;font-family:Menlo,monospace;letter-spacing:.18em;color:#C9AB76">ImeceOS · DCC</div>
<div style="padding:24px"><h1 style="font-size:20px;line-height:1.3;color:#14171C;margin:0 0 12px">${esc(o.title)}</h1><p style="font-size:15px;line-height:1.5;color:#374151;margin:0 0 12px;white-space:pre-line">${esc(o.intro)}</p>
<table style="border-collapse:collapse">${o.rows.map(row).join('')}</table>
<p style="margin:20px 0 0"><a href="${o.link}" style="background:#83652E;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px;display:inline-block">${esc(o.button ?? tx('Open in app'))}</a></p></div></div>
<p style="font-size:12px;color:#5B6472;text-align:center"><a href="${site()}/app/account/notifications" style="color:#83652E">${tx('Notification preferences')}</a></p></div></body></html>`;
}

export type DEv = 'dc_mail' | 'dc_response' | 'dc_due' | 'dc_transmittal' | 'dc_review' | 'dc_review_done' | 'dc_notice' | 'dc_sd_request' | 'dc_sd_submit';
const CAT: Record<DEv, 'assigned' | 'due' | 'follow'> = { dc_mail: 'assigned', dc_response: 'follow', dc_due: 'due', dc_transmittal: 'assigned', dc_review: 'assigned', dc_review_done: 'follow', dc_notice: 'follow', dc_sd_request: 'assigned', dc_sd_submit: 'follow' };

/** In-app notification always; e-mail per event rule + personal preference + quiet hours. */
export async function dccNotify(s: SupabaseClient, m: { event: DEv; userIds: string[]; title: string; body?: string; link: string; rows?: [string, string][]; actorId?: string; critical?: boolean; dedupe?: (u: string) => string }) {
  const ids = Array.from(new Set(m.userIds.filter(Boolean))).filter((u) => u !== m.actorId);
  if (!ids.length) return 0;
  const [{ data: rule }, { data: prefs }, { data: sets }, { data: profs }] = await Promise.all([
    s.from('notify_rules').select('email').eq('event', m.event).maybeSingle(),
    s.from('notify_prefs').select('*').in('user_id', ids),
    s.from('notify_settings').select('*').in('user_id', ids),
    s.from('profiles').select('id, email, status').in('id', ids),
  ]);
  const cat = CAT[m.event];
  const rows = ids.filter((u) => profs?.find((p) => p.id === u)?.status === 'active').map((uid) => {
    const pref = prefs?.find((p) => p.user_id === uid && p.category === cat);
    const email = (rule?.email ?? true) && (pref ? pref.email : cat !== 'follow');
    const now = email && (m.critical || !inQuiet(sets?.find((x) => x.user_id === uid)));
    return { user_id: uid, event: m.event, title: m.title, body: m.body ?? null, link: m.link, critical: !!m.critical, dedupe_key: m.dedupe?.(uid) ?? null, email_wanted: email, emailed_at: now ? new Date().toISOString() : null };
  });
  if (!rows.length) return 0;
  const { data: ins } = await s.from('notifications').upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('user_id, emailed_at');
  for (const r of ins ?? []) {
    if (!r.emailed_at) continue;
    const to = profs?.find((p) => p.id === r.user_id)?.email;
    if (to) await sendMail(to, m.title, dccMailHtml({ title: m.title, intro: m.body ?? '', rows: m.rows ?? [], link: site() + m.link }));
  }
  return ins?.length ?? 0;
}
