'use server';
import { tx, L, uiLocale } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive, displayName } from '@/lib/session';
import { fail } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { loadEff } from '@/lib/perms';
import { NCR_MOD, NCR_BASE, NEXT, BACK, SEVERITY, STAGES, parseLine, mediaKind, stageLabel, linkLabel } from '@/lib/ncr';
import { notify, assigneeUsers, followerUsers, teamUsers, roundRobinPick } from '@/lib/notify';
import { todayIst } from '@/lib/day';

type Ctx = Awaited<ReturnType<typeof requireActive>>;
async function ctx(act: 'create' | 'edit' | 'delete') {
  const c = await requireActive();
  const eff = await loadEff(c.supabase, c.user.id, c.profile.role);
  if (!eff.can(NCR_MOD, act)) fail(tx('You do not have permission for this action.'));
  return c;
}
const page = (id: string) => `${NCR_BASE}/${id}`;
const done = (id: string) => { revalidatePath(page(id)); revalidatePath(NCR_BASE); };
const like = (s: string) => `%${s.replace(/[%_,()*]/g, ' ').trim()}%`;

async function sys(c: Ctx, ncr_id: string, body: string, meta?: any) {
  await c.supabase.from('ncr_entries').insert({ ncr_id, kind: 'system', body, meta: meta ?? null });
}
const ncrRow = async (c: Ctx, id: string) => (await c.supabase.from('ncr').select('id, number, title, severity, status, due_date, location, project_id, created_by').eq('id', id).single()).data;
const who = (c: Ctx) => displayName(c.profile);
async function touch(c: Ctx, id: string) { await c.supabase.from('ncr').update({ updated_at: new Date().toISOString() }).eq('id', id); }

async function nextNumber(c: Ctx) {
  const y = Number(todayIst().slice(0, 4));
  const { count } = await c.supabase.from('ncr').select('id', { count: 'exact', head: true }).like('number', `NCR-${y}-%`);
  return `NCR-${y}-${String((count ?? 0) + 1).padStart(4, '0')}`;
}

// ───────────── Open ─────────────
/** Opens a draft NCR from the QR / location page and goes to the chat. */
export async function createNcr(f: FormData) {
  const c = await ctx('create');
  let project_id = str(f, 'project_id');
  const location_id = str(f, 'location_id');
  let locText = str(f, 'location');
  if (location_id) {
    const { data: l } = await c.supabase.from('site_locations').select('project_id, code, name').eq('id', location_id).single();
    if (!l) fail(tx('Location not found.'));
    project_id = l!.project_id; locText = `${l!.code} · ${l!.name}`;
  }
  if (!project_id) fail(tx('Select a project.'));
  if (!location_id && !locText) fail(tx('Select the location by QR or type it.'));
  const row: Record<string, any> = {
    project_id, location_id, location: locText, number: await nextNumber(c), status: 'draft', severity: 'minor',
    title: str(f, 'title') ?? tx('New NCR · {v0}', { v0: locText }), raised_by: displayName(c.profile),
    plan_id: str(f, 'plan_id'), pin_x: num(f, 'pin_x'), pin_y: num(f, 'pin_y'),
  };
  for (let i = 0; i < 3; i++) {
    const { data, error } = await c.supabase.from('ncr').insert(row).select('id').single();
    if (!error) {
      await sys(c, data!.id, `${location_id ? tx('Selected by QR / location') : tx('Location typed manually')} · ${locText}`);
      if (row.plan_id && row.pin_x !== null) await sys(c, data!.id, tx('Pin placed on the floor plan'), { plan_id: row.plan_id, x: row.pin_x, y: row.pin_y });
      await audit(c.supabase, c.user, 'ncr_create', row.number);
      revalidatePath(NCR_BASE);
      redirect(`${page(data!.id)}?sekme=sohbet`);
    }
    if (error.code !== '23505') fail(error.message);
    row.number = await nextNumber(c) + `-${i + 1}`; // if the number collides for two records opened at the same moment
  }
  fail(tx('Could not generate a number, try again.'));
}

// ───────────── Sohbet ─────────────
/** Chat line: plain note + / commands (link, assign, severity, due date, title). */
export async function addEntry(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'ncr_id')!;
  const raw = str(f, 'body');
  if (!raw) return;
  const { text, cmds } = parseLine(raw);
  if (text) {
    const { error } = await c.supabase.from('ncr_entries').insert({ ncr_id: id, kind: 'text', body: text });
    if (error) return { error: error.message };
  }
  for (const { cmd, arg } of cmds) await runCmd(c, id, cmd, arg, text);
  if (text) await entryNotice(c, id, text);
  if (text && !cmds.length) {
    const { data: n } = await c.supabase.from('ncr').select('description').eq('id', id).single();
    if (!n?.description) await c.supabase.from('ncr').update({ description: text }).eq('id', id); // the first note becomes the description
  }
  await touch(c, id);
  done(id);
}

/** Entry in chat: one batched notification to assignees + followers in a 15-minute window. */
async function entryNotice(c: Ctx, id: string, text: string) {
  const n = await ncrRow(c, id);
  if (!n || n.status === 'draft') return;
  const [a, f] = await Promise.all([assigneeUsers(c.supabase, id), followerUsers(c.supabase, id)]);
  const slot = Math.floor(Date.now() / 900000);
  await notify(c.supabase, { event: 'entry', ncr: n, userIds: [...a.ids, ...f], actorId: c.user.id, title: tx('{v0} · new entry in chat', { v0: n.number }), body: `${who(c)}: ${text.slice(0, 160)}`, dedupe: (u) => `entry:${id}:${u}:${slot}` });
}

/** The card of Task Management meant by a key or a few words: an action from a meeting, or any other card; open ones first. */
async function card(s: Ctx['supabase'], arg: string, action: boolean) {
  const q = s.from('tm_items').select('id, key, title').or(`key.ilike.${like(arg)},title.ilike.${like(arg)}`).is('archived_at', null).order('resolved_at', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false }).limit(1);
  return (await (action ? q.eq('type_code', 'ACT') : q.neq('type_code', 'ACT'))).data;
}

async function runCmd(c: Ctx, id: string, cmd: string, arg: string, text = '') {
  const s = c.supabase;
  const miss = (what: string) => sys(c, id, tx('Not found: {what} “{arg}”', { what, arg }));
  if (cmd === 'mention') {
    const a = await findAssignee(c, arg, true);
    if (!a) return; // an unmatched @ is silently ignored (may be an email address etc.)
    const n = await ncrRow(c, id);
    if (n) await notify(c.supabase, { event: 'mention', ncr: n, userIds: [a.ref], actorId: c.user.id, title: tx('{who} mentioned you · {number}', { who: who(c), number: n.number }), body: text.slice(0, 200) });
    return;
  }
  if (!arg) return sys(c, id, tx('Missing command value: write a value for {v0}', { v0: cmd }));
  if (cmd === 'po') {
    const { data } = await s.from('po').select('id, number, title').ilike('number', like(arg)).order('created_at', { ascending: false }).limit(1);
    if (!data?.length) return miss(tx('order'));
    return link(c, id, 'po', data[0].id, `${data[0].number} · ${data[0].title}`);
  }
  if (cmd === 'meeting') {
    const data = await card(s, arg, true);
    if (!data?.length) return miss(tx('meeting item'));
    return link(c, id, 'meeting', data[0].id, `${data[0].key} · ${data[0].title}`);
  }
  if (cmd === 'task') {
    const data = await card(s, arg, false);
    if (!data?.length) return miss(tx('task'));
    return link(c, id, 'task', data[0].id, `${data[0].key} · ${data[0].title}`);
  }
  if (cmd === 'wps') {
    const { data } = await s.from('wps_nodes').select('code, name').or(`code.ilike.${arg.replace(/[%_,()*]/g, '')}%,name.ilike.${like(arg)}`).order('code').limit(1);
    if (!data?.length) return miss('WPS');
    return link(c, id, 'wps', data[0].code, `${data[0].code} · ${data[0].name}`);
  }
  if (cmd === 'cost') {
    const { data } = await s.from('cost_codes').select('code, name').or(`code.ilike.${arg.replace(/[%_,()*]/g, '')}%,name.ilike.${like(arg)}`).order('code').limit(1);
    if (!data?.length) return miss(tx('cost code'));
    await s.from('ncr_costs').upsert({ ncr_id: id, cost_code: data[0].code, suggested: false }, { onConflict: 'ncr_id,cost_code', ignoreDuplicates: true });
    return sys(c, id, tx('Cost code added: {code} · {name}', { code: data[0].code, name: data[0].name }));
  }
  if (cmd === 'assign') {
    // "/ata onay <name>" → approver, "/ata takip <name>" → follower, otherwise assignee
    const m = arg.match(/^(onay|onaylayan|takip|takipçi)\s+(.+)$/i);
    const role = m ? (/^onay/i.test(m[1]) ? 'approver' : 'watcher') : 'responsible';
    const a = await findAssignee(c, m ? m[2] : arg);
    if (!a) return miss(tx('assignee (crew / person / company)'));
    return assign(c, id, a, role);
  }
  if (cmd === 'severity') {
    const v = SEVERITY.find(([k, l]) => k === arg.toLowerCase() || l.toLocaleLowerCase('tr-TR') === arg.toLocaleLowerCase('tr-TR'));
    if (!v) return sys(c, id, tx('Severity: write minor, major or critical'));
    await s.from('ncr').update({ severity: v[0] }).eq('id', id);
    return sys(c, id, tx('Severity: {v0}', { v0: v[1] }));
  }
  if (cmd === 'title') { await s.from('ncr').update({ title: arg }).eq('id', id); return sys(c, id, tx('Title: {v0}', { v0: arg })); }
  if (cmd === 'due') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(arg)) return sys(c, id, tx('Due date: write as YYYY-MM-DD'));
    await s.from('ncr').update({ due_date: arg }).eq('id', id);
    return sys(c, id, tx('Due date: {v0}', { v0: arg }));
  }
}

type Who = { kind: 'team' | 'user' | 'vendor'; ref: string; label: string };
const ROLE_L: Record<string, string> = L({ responsible: 'Responsible party', approver: 'Approving party', watcher: 'Follower' });
/** Add assignee + notify. In a round-robin crew the least loaded member is also added as a person. */
async function assign(c: Ctx, id: string, a: Who, role: string) {
  const s = c.supabase;
  await s.from('ncr_assignees').upsert({ ncr_id: id, kind: a.kind, ref: a.ref, role }, { onConflict: 'ncr_id,kind,ref' });
  if (a.kind === 'vendor' && role === 'responsible') await s.from('ncr').update({ vendor_id: a.ref }).eq('id', id).is('vendor_id', null);
  await sys(c, id, `${ROLE_L[role]}: ${a.label}`);
  let extra: string | null = null;
  if (a.kind === 'team' && role === 'responsible') {
    const { data: t } = await s.from('teams').select('route_mode').eq('code', a.ref).single();
    if (t?.route_mode === 'round_robin') {
      extra = await roundRobinPick(s, a.ref);
      if (extra) {
        await s.from('ncr_assignees').upsert({ ncr_id: id, kind: 'user', ref: extra, role: 'responsible' }, { onConflict: 'ncr_id,kind,ref', ignoreDuplicates: true });
        const { data: p } = await s.from('profiles').select('first_name, last_name, email').eq('id', extra).single();
        if (p) await sys(c, id, tx('Assigned in turn: {v0}', { v0: displayName(p) }));
      }
    }
  }
  const n = await ncrRow(c, id);
  if (!n || n.status === 'draft') return; // no notification while draft; everyone is notified when the NCR is opened
  const ids = a.kind === 'user' ? [a.ref] : a.kind === 'team' ? (extra ? [extra, ...(await teamUsers(s, [a.ref], 'lead'))] : await teamUsers(s, [a.ref])) : (await assigneeUsers(s, id, [role])).ids;
  await notify(s, { event: role === 'approver' && n.status === 'approval' ? 'approval' : 'assigned', ncr: n, userIds: ids, actorId: c.user.id, viaTeam: a.kind === 'team' ? new Set(ids.filter((x) => x !== extra)) : undefined,
    title: tx('{v0} assigned to you{v1} · {v2}', { v0: n.number, v1: a.kind === 'team' ? tx('to your crew ') : '', v2: n.title }), body: tx('{who} added as {role}: {label}', { who: who(c), role: ROLE_L[role].toLocaleLowerCase(uiLocale()), label: a.label }), expected: STAGES.find((x) => x.key === n.status)?.need });
}

async function findAssignee(c: Ctx, q: string, usersOnly = false): Promise<Who | null> {
  const s = c.supabase, t = q.trim();
  if (!t) return null;
  if (usersOnly) {
    const { data: pr } = await s.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').or(`first_name.ilike.${t.replace(/[%_,()*]/g, '')}%,email.ilike.${t.replace(/[%_,()*]/g, '')}%`).limit(1);
    return pr?.length ? { kind: 'user', ref: pr[0].id, label: displayName(pr[0]) } : null;
  }
  const { data: tm } = await s.from('teams').select('code, name').or(`code.ilike.${like(t)},name.ilike.${like(t)}`).limit(1);
  if (tm?.length) return { kind: 'team', ref: tm[0].code, label: tx('Crew · {v0}', { v0: tm[0].name }) };
  const w = t.split(/\s+/)[0];
  const { data: pr } = await s.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').or(`first_name.ilike.${like(w)},last_name.ilike.${like(w)},email.ilike.${like(w)}`).limit(1);
  if (pr?.length) return { kind: 'user', ref: pr[0].id, label: displayName(pr[0]) };
  const { data: v } = await s.from('vendors').select('id, name').ilike('name', like(t)).limit(1);
  if (v?.length) return { kind: 'vendor', ref: v[0].id, label: tx('Company · {v0}', { v0: v[0].name }) };
  return null;
}

/** Link + when an order is linked, adds the WPS and cost codes of its items as suggestions. */
async function link(c: Ctx, id: string, type: 'po' | 'meeting' | 'task' | 'wps', ref: string, label: string) {
  const s = c.supabase;
  const { error } = await s.from('ncr_links').upsert({ ncr_id: id, link_type: type, ref, label, suggested: false }, { onConflict: 'ncr_id,link_type,ref' });
  if (error) return sys(c, id, tx('Could not link: {v0}', { v0: error.message }));
  await sys(c, id, tx('Linked · {v0}: {v1}', { v0: linkLabel(type), v1: label }));
  if (type === 'wps') { const { data: n } = await s.from('ncr').select('wps_code').eq('id', id).single(); if (!n?.wps_code) await s.from('ncr').update({ wps_code: ref }).eq('id', id); }
  if (type === 'po') {
    const { data: lines } = await s.from('po_lines_r').select('wps_code, cost_code').eq('po_id', ref).eq('deleted', false);
    const wps = Array.from(new Set((lines ?? []).map((l) => l.wps_code).filter(Boolean))) as string[];
    const cc = Array.from(new Set((lines ?? []).map((l) => l.cost_code).filter(Boolean))) as string[];
    if (wps.length) {
      const { data: nodes } = await s.from('wps_nodes').select('code, name').in('code', wps);
      for (const w of nodes ?? []) await s.from('ncr_links').upsert({ ncr_id: id, link_type: 'wps', ref: w.code, label: `${w.code} · ${w.name}`, suggested: true }, { onConflict: 'ncr_id,link_type,ref', ignoreDuplicates: true });
    }
    if (cc.length) {
      const { data: codes } = await s.from('cost_codes').select('code').in('code', cc);
      for (const k of codes ?? []) await s.from('ncr_costs').upsert({ ncr_id: id, cost_code: k.code, suggested: true }, { onConflict: 'ncr_id,cost_code', ignoreDuplicates: true });
    }
    if (wps.length || cc.length) await sys(c, id, tx('Suggestion from order: {v0} WPS, {v1} cost codes (confirm in detail)', { v0: wps.length, v1: cc.length }));
  }
}

// ───────────── Medya ─────────────
/** The browser uploads the file directly to storage; here the record is opened and added to the chat. */
export async function registerMedia(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'ncr_id')!, path = str(f, 'storage_path')!, name = str(f, 'file_name') ?? 'dosya', mime = str(f, 'mime') ?? '';
  if (!path.startsWith(`ncr/${id}/`)) fail(tx('Invalid file path.'));
  const category = str(f, 'category') === 'closure' ? 'closure' : 'evidence', seconds = num(f, 'seconds');
  const { data: a, error } = await c.supabase.from('attachments').insert({ doc_type: 'ncr', doc_id: id, category, file_name: name, storage_path: path, size_bytes: num(f, 'size'), uploaded_by: c.user.id }).select('id').single();
  if (error) fail(error.message);
  const kind = mediaKind(mime);
  await c.supabase.from('ncr_entries').insert({ ncr_id: id, kind, body: str(f, 'caption'), attachment_id: a!.id, meta: { mime, category, seconds } });
  await touch(c, id);
  done(id);
}
export async function removeEntry(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'ncr_id')!;
  const { data: e } = await c.supabase.from('ncr_entries').select('created_by, attachment_id, attachments(storage_path)').eq('id', str(f, 'entry_id')!).single();
  if (!e) return;
  if (e.created_by !== c.user.id && c.profile.role !== 'admin') fail(tx('You can only delete your own entry.'));
  const sp = (e as any).attachments?.storage_path;
  if (sp) await c.supabase.storage.from('attachments').remove([sp]);
  await c.supabase.from('ncr_entries').delete().eq('id', str(f, 'entry_id')!);
  if (e.attachment_id) await c.supabase.from('attachments').delete().eq('id', e.attachment_id);
  done(id);
}

// ───────────── Detail ─────────────
export async function saveDetail(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, '_id')!;
  const patch: Record<string, any> = {};
  for (const k of ['title', 'severity', 'category', 'discipline', 'description', 'due_date', 'root_cause', 'corrective_action', 'verification', 'approval_note', 'backcharge_vendor_id', 'currency', 'location']) if (f.has(k)) patch[k] = str(f, k);
  if (f.has('_bc')) patch.backcharge = bool(f, 'backcharge');
  if ('title' in patch && !patch.title) fail(tx('The title cannot be empty.'));
  if ('severity' in patch && !patch.severity) delete patch.severity;
  if (patch.backcharge && !patch.backcharge_vendor_id) {
    const { data: n } = await c.supabase.from('ncr').select('vendor_id').eq('id', id).single();
    patch.backcharge_vendor_id = n?.vendor_id ?? null;
  }
  patch.updated_at = new Date().toISOString();
  const { error } = await c.supabase.from('ncr').update(patch).eq('id', id);
  if (error) fail(error.message);
  done(id);
}
export async function addLinkForm(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'ncr_id')!, type = str(f, 'link_type') as any, q = str(f, 'q');
  if (!q) fail(tx('Type the value to search for.'));
  const cmd = type === 'meeting' ? 'meeting' : type === 'task' ? 'task' : type === 'wps' ? 'wps' : type === 'cost' ? 'cost' : type === 'assign' ? 'assign' : 'po';
  if (cmd === 'assign') {
    const a = await findAssignee(c, q!);
    if (!a) await sys(c, id, tx('Not found: assignee “{v0}”', { v0: q }));
    else await assign(c, id, a, ['approver', 'watcher'].includes(str(f, 'role') ?? '') ? str(f, 'role')! : 'responsible');
  } else await runCmd(c, id, cmd, q!);
  await touch(c, id);
  done(id);
}
export async function acceptLink(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'ncr_id')!;
  if (str(f, 'link_type') === 'cost') await c.supabase.from('ncr_costs').update({ suggested: false }).eq('ncr_id', id).eq('cost_code', str(f, 'ref')!);
  else await c.supabase.from('ncr_links').update({ suggested: false }).eq('ncr_id', id).eq('link_type', str(f, 'link_type')!).eq('ref', str(f, 'ref')!);
  done(id);
}
export async function removeLink(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'ncr_id')!;
  if (str(f, 'link_type') === 'cost') await c.supabase.from('ncr_costs').delete().eq('ncr_id', id).eq('cost_code', str(f, 'ref')!);
  else await c.supabase.from('ncr_links').delete().eq('ncr_id', id).eq('link_type', str(f, 'link_type')!).eq('ref', str(f, 'ref')!);
  await sys(c, id, tx('Link removed: {v0}', { v0: str(f, 'label') ?? str(f, 'ref') }));
  done(id);
}
export async function removeAssignee(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'ncr_id')!;
  await c.supabase.from('ncr_assignees').delete().eq('ncr_id', id).eq('kind', str(f, 'kind')!).eq('ref', str(f, 'ref')!);
  await sys(c, id, tx('Assignee removed: {v0}', { v0: str(f, 'label') ?? '' }));
  done(id);
}
export async function saveCost(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'ncr_id')!;
  const { error } = await c.supabase.from('ncr_costs').update({ est_amount: moneyIn(f, 'est_amount'), actual_amount: moneyIn(f, 'actual_amount'), note: str(f, 'note'), suggested: false }).eq('ncr_id', id).eq('cost_code', str(f, 'cost_code')!);
  if (error) fail(error.message);
  done(id);
}

// ───────────── Life cycle ─────────────
export async function advance(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, '_id')!, to = str(f, 'to')!;
  const { data: n } = await c.supabase.from('ncr').select('*').eq('id', id).single();
  if (!n) fail(tx('No NCR.'));
  const from = n!.status;
  if (to === 'void') {
    if (from === 'closed') fail(tx('A closed NCR cannot be cancelled.'));
  } else if (NEXT[from] === to) {
    const { count: assignees } = await c.supabase.from('ncr_assignees').select('ncr_id', { count: 'exact', head: true }).eq('ncr_id', id);
    if (to === 'open') {
      if (!n!.title || /^(Yeni|New) NCR/.test(n!.title)) fail(tx('Write a title before opening the NCR (/title … in chat, or Detail).'));
      if (!assignees) fail(tx('Assign at least one assignee (/assign Quality, /assign Ali or /assign company name in chat).'));
    }
    if (to === 'action' && !n!.root_cause) fail(tx('The root cause must be written to move to corrective action.'));
    if (to === 'verify') {
      if (!n!.corrective_action) fail(tx('The corrective action must be written to send to verification.'));
      const { count } = await c.supabase.from('attachments').select('id', { count: 'exact', head: true }).eq('doc_type', 'ncr').eq('doc_id', id).eq('category', 'closure');
      if (!count) fail(tx('Upload at least one closing evidence (photo / video / audio).'));
    }
    if (to === 'approval') {
      if (!n!.verification) fail(tx('A verification note must be entered.'));
      await c.supabase.from('ncr').update({ verified_by: c.user.id, verified_at: new Date().toISOString() }).eq('id', id);
    }
    if (to === 'closed') {
      if (!n!.disposition) fail(tx('The NCR cannot be closed without a decision: select it in General › Decision.'));
      const by = str(f, 'approved_by') ?? n!.approved_by;
      if (!by) fail(tx('Enter the person who approves the closing (consultant / employer representative).'));
      await c.supabase.from('ncr').update({ approved_by: by, approved_at: new Date().toISOString(), closed_date: todayIst() }).eq('id', id);
    }
  } else if (BACK[from] !== to) fail(tx('This stage transition cannot be made.'));
  const { error } = await c.supabase.from('ncr').update({ status: to, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) fail(error.message);
  await sys(c, id, `${BACK[from] === to ? tx('Sent back') : tx('Stage')}: ${stageLabel(from)} → ${stageLabel(to)}${str(f, 'note') ? ` · ${str(f, 'note')}` : ''}`);
  await audit(c.supabase, c.user, 'ncr_stage', n!.number, { from, to });
  await stageNotice(c, { ...n!, status: to }, from, to);
  done(id);
}

/** Stage notifications: "assigned" to assignees on opening, then "work waiting" to the owner of the stage, "stage changed" to the others. */
async function stageNotice(c: Ctx, n: any, from: string, to: string) {
  const s = c.supabase;
  const resp = await assigneeUsers(s, n.id, ['responsible']);
  const fol = await followerUsers(s, n.id);
  const base = { ncr: n, actorId: c.user.id };
  if (from === 'draft' && to === 'open') {
    await notify(s, { ...base, event: 'assigned', userIds: resp.ids, viaTeam: resp.viaTeam, title: tx('{v0} assigned to you · {v1}', { v0: n.number, v1: n.title }), body: tx('{v0} recorded this nonconformance on site.', { v0: who(c) }), expected: STAGES[1].need });
    return;
  }
  let owners: string[] = [];
  if (to === 'action') owners = resp.ids;
  if (to === 'open' || to === 'verify') {
    // Quality stages: the Quality department ones among assigned crews; if none, all assignees
    const { data: q } = await s.from('teams').select('code').in('code', resp.teamCodes.length ? resp.teamCodes : ['__']).ilike('department', 'Kalite%');
    owners = q?.length ? await teamUsers(s, q.map((x) => x.code)) : resp.ids;
  }
  if (to === 'approval') {
    owners = (await assigneeUsers(s, n.id, ['approver'])).ids;
    if (!owners.length) owners = [n.created_by];
    await notify(s, { ...base, event: 'approval', userIds: owners, title: tx('{v0} is awaiting your closing approval', { v0: n.number }), body: tx('{v0} completed the verification.', { v0: who(c) }), expected: STAGES[4].need });
  } else if (owners.length && !['closed', 'void'].includes(to)) {
    await notify(s, { ...base, event: 'pending', userIds: owners, title: tx('{v0} · work waiting for you: {v1}', { v0: n.number, v1: stageLabel(to) }), body: `${who(c)}: ${stageLabel(from)} → ${stageLabel(to)}`, expected: STAGES.find((x) => x.key === to)?.need });
  }
  const rest = [...resp.ids, ...fol].filter((u) => !owners.includes(u));
  await notify(s, { ...base, event: ['closed', 'void'].includes(to) ? 'closed' : 'stage', userIds: rest, title: `${n.number} · ${to === 'void' ? tx('cancelled') : to === 'closed' ? tx('now closed') : tx('stage: {v0}', { v0: stageLabel(to) })}`, body: `${who(c)}: ${stageLabel(from)} → ${stageLabel(to)}` });
}

// ───────────── Pin ─────────────
export async function savePin(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'ncr_id')!;
  const x = num(f, 'pin_x'), y = num(f, 'pin_y');
  if (x === null || y === null || x < 0 || x > 1 || y < 0 || y > 1) fail(tx('Tap a point on the plan.'));
  await c.supabase.from('ncr').update({ plan_id: str(f, 'plan_id'), pin_x: x, pin_y: y }).eq('id', id);
  await sys(c, id, tx('Pin placed on the floor plan'), { plan_id: str(f, 'plan_id'), x, y });
  done(id);
  redirect(`${page(id)}?sekme=${str(f, 'back') ?? 'sohbet'}`);
}

// ───────────── Location and plan management ─────────────
export async function saveLocation(f: FormData) {
  const c = await ctx('create');
  const row = { project_id: str(f, 'project_id'), parent_id: str(f, 'parent_id'), code: str(f, 'code')?.toUpperCase(), name: str(f, 'name'), kind: str(f, 'kind') ?? 'room', notes: str(f, 'notes') };
  if (!row.project_id || !row.code || !row.name) fail(tx('Project, code and name are required.'));
  const id = str(f, '_id');
  const { error } = id ? await c.supabase.from('site_locations').update(row).eq('id', id) : await c.supabase.from('site_locations').insert(row);
  if (error) fail(error.code === '23505' ? tx('This code already exists in this project.') : error.message);
  revalidatePath(`${NCR_BASE}/lokasyonlar`);
}
export async function deleteLocation(f: FormData) {
  const c = await ctx('delete');
  const { error } = await c.supabase.from('site_locations').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath(`${NCR_BASE}/lokasyonlar`);
}
export async function registerPlan(f: FormData) {
  const c = await ctx('create');
  const project_id = str(f, 'project_id'), path = str(f, 'storage_path');
  if (!project_id || !path?.startsWith('plans/')) fail(tx('The plan file could not be uploaded.'));
  const location_id = str(f, 'location_id');
  if (location_id) await c.supabase.from('site_plans').update({ is_current: false }).eq('location_id', location_id);
  const { error } = await c.supabase.from('site_plans').insert({ project_id, location_id, title: str(f, 'title') ?? str(f, 'file_name') ?? tx('Plan'), rev: str(f, 'rev') ?? 'A', storage_path: path, file_name: str(f, 'file_name') ?? 'plan' });
  if (error) fail(error.message);
  revalidatePath(`${NCR_BASE}/lokasyonlar`);
}

/** Renew QR: if the label is lost the old code becomes invalid and a new label is printed. */
export async function renewQr(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, 'id')!;
  const { data: l } = await c.supabase.from('site_locations').select('code, qr_rev').eq('id', id).single();
  if (!l) fail(tx('No location.'));
  const token = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const { error } = await c.supabase.from('site_locations').update({ qr_token: token, qr_rev: (l!.qr_rev ?? 1) + 1, qr_printed_at: null, qr_scans: 0 }).eq('id', id);
  if (error) fail(error.message);
  await audit(c.supabase, c.user, 'qr_renew', l!.code);
  revalidatePath(`${NCR_BASE}/qr`); revalidatePath(`${NCR_BASE}/lokasyonlar`);
  if (str(f, 'back') === 'lok') redirect(`${NCR_BASE}/lok/${token}`);
}

/** Bulk add rooms: each line "code; name; parent code; type" (copy-paste from Excel, tabs also work). */
export async function bulkLocations(f: FormData) {
  const c = await ctx('create');
  const project_id = str(f, 'project_id');
  const text = str(f, 'rows');
  if (!project_id || !text) fail(tx('Project and rows are required.'));
  const { data: ex } = await c.supabase.from('site_locations').select('id, code').eq('project_id', project_id!);
  const byCode = new Map((ex ?? []).map((l) => [l.code, l.id]));
  let added = 0;
  for (const line of text!.split(/\r?\n/)) {
    const [code, name, parent, kind] = line.split(/[;\t]/).map((x) => x?.trim());
    if (!code || !name || /^kod$/i.test(code)) continue;
    const K = code.toUpperCase();
    if (byCode.has(K)) continue;
    const { data, error } = await c.supabase.from('site_locations').insert({ project_id, code: K, name, parent_id: parent ? byCode.get(parent.toUpperCase()) ?? null : null, kind: ['block', 'floor', 'room', 'zone', 'equipment'].includes(kind ?? '') ? kind : 'room' }).select('id').single();
    if (!error) { byCode.set(K, data!.id); added++; }
  }
  revalidatePath(`${NCR_BASE}/qr`); revalidatePath(`${NCR_BASE}/lokasyonlar`);
  redirect(`${NCR_BASE}/qr?p=${project_id}&ok=${encodeURIComponent(tx('{n} rooms added', { n: added }))}`);
}

// ───────── Decision (disposition), containment, effectiveness check (0056) ─────────
const DISPOSITIONS: [string, string][] = L([['use_as_is', 'Use as is'], ['rework', 'Rework (bring to specification)'], ['repair', 'Repair (permanent deviation)'], ['scrap', 'Scrap / remove'], ['return_to_vendor', 'Return to vendor']]);
const dispLabel = (k?: string | null) => DISPOSITIONS.find(([x]) => x === k)?.[1] ?? '—';

export async function saveDisposition(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, '_id')!;
  const { data: n } = await c.supabase.from('ncr').select('status, disposition').eq('id', id).single();
  if (n?.status === 'closed') fail(tx('The decision of a closed NCR cannot be changed.'));
  const patch = { disposition: str(f, 'disposition'), disposition_note: str(f, 'disposition_note'), containment: str(f, 'containment'), updated_at: new Date().toISOString() };
  const { error } = await c.supabase.from('ncr').update(patch).eq('id', id);
  if (error) fail(error.message);
  if (patch.disposition !== n?.disposition) await sys(c, id, tx('Decision: {d} · {who}', { d: dispLabel(patch.disposition), who: who(c) }));
  done(id);
}

export async function saveEffectiveness(f: FormData) {
  const c = await ctx('edit');
  const id = str(f, '_id')!;
  const patch: Record<string, any> = { effectiveness_due: str(f, 'effectiveness_due'), effectiveness_note: str(f, 'effectiveness_note'), updated_at: new Date().toISOString() };
  const res = str(f, 'effectiveness_result');
  if (res) patch.effectiveness_result = res;
  const { error } = await c.supabase.from('ncr').update(patch).eq('id', id);
  if (error) fail(error.message);
  if (res) await sys(c, id, tx('Effectiveness check: {v0} · {v1}', { v0: res === 'effective' ? tx('effective') : tx('not effective'), v1: who(c) }));
  done(id);
}
