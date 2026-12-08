'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import type { Item, Space } from '@/lib/tasks';
import { todayTR } from '@/lib/tasks';
import { applyTransition, history, loadCatalog, notifyUsers, spaceRole, isLeadRole, spawnFromRecurrence } from '@/lib/tasks-server';
import { readNumber } from '@/lib/form-number';

const S = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? '').trim(); return v || null; };
const N = (fd: FormData, k: string) => readNumber(String(fd.get(k) ?? ''));
const back = (to: string, q: Record<string, string>): never => redirect(`${to}${to.includes('?') ? '&' : '?'}${new URLSearchParams(q)}`);
const why = (m: string) => (/row-level security/i.test(m) ? 'Bu işlem için yetkiniz yok (alan üyeliği / rol).' : /duplicate key/i.test(m) ? 'Bu kayıt zaten var.' : m);

async function itemByKey(s: any, key: string) {
  const { data: item } = await s.from('tm_items').select('*').eq('key', key).maybeSingle();
  if (!item) return null;
  const { data: space } = await s.from('tm_spaces').select('*').eq('id', item.space_id).single();
  return { item: item as Item, space: space as Space };
}

/** ERP kayıt bağlantıları: "WPS:03.02.04, CC:C-3240, PO-2026-0418" gibi serbest girişi çözer. */
function parseRecords(raw: string | null): { record_type: string; record_ref: string }[] {
  if (!raw) return [];
  return raw.split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^([A-Z]{2,4})\s*[:=]\s*(.+)$/i);
    if (m) return { record_type: m[1].toUpperCase(), record_ref: m[2].trim() };
    const p = x.match(/^(MR|RFQ|PO|SHP|TRP|NCR|MRR|VAR|MTG|EQ)[-\s]/i);
    if (p) return { record_type: p[1].toUpperCase(), record_ref: x };
    if (/^\d{2}(\.\d{2})*$/.test(x)) return { record_type: 'WPS', record_ref: x };
    if (/^C-\d+/i.test(x)) return { record_type: 'CC', record_ref: x.toUpperCase() };
    return { record_type: 'DOC', record_ref: x };
  });
}

// ───────── Görev ─────────
export async function createItem(fd: FormData) {
  const { supabase, user } = await requireActive();
  const space_id = S(fd, 'space_id'), title = S(fd, 'title'), type = S(fd, 'type_code') ?? 'TSK';
  const to = S(fd, 'back') ?? '/app/tasks/new';
  if (!space_id || !title) back(to, { err: 'Alan ve özet zorunlu' });
  const cat = await loadCatalog(supabase);
  const wf = cat.W[cat.T[type]?.workflow_code ?? 'STANDARD'];
  let parent_id = S(fd, 'parent_id');
  const parentKey = S(fd, 'parent_key');
  if (!parent_id && parentKey) { const { data: p } = await supabase.from('tm_items').select('id').eq('key', parentKey.toUpperCase()).maybeSingle(); parent_id = p?.id ?? null; }
  const { data: it, error } = await supabase.from('tm_items').insert({
    space_id, type_code: parent_id && type === 'TSK' && fd.get('as_sub') ? 'SUB' : type, parent_id, title, description: S(fd, 'description'),
    status: wf?.initial ?? 'TODO', priority: S(fd, 'priority') ?? 'normal', assignee_id: S(fd, 'assignee_id'), reporter_id: user.id,
    start_date: S(fd, 'start_date'), due_date: S(fd, 'due_date'), estimate_min: N(fd, 'estimate_h') != null ? Math.round(N(fd, 'estimate_h')! * 60) : null,
    confidential: fd.get('confidential') === 'on', labels: (S(fd, 'labels') ?? '').split(',').map((x) => x.trim()).filter(Boolean),
    meeting_id: S(fd, 'meeting_id'),
  }).select('id, key, assignee_id').single();
  if (error || !it) back(to, { err: why(error?.message ?? 'Kaydedilemedi') });
  const recs = parseRecords(S(fd, 'records'));
  if (recs.length) await supabase.from('tm_record_links').insert(recs.map((r) => ({ item_id: it!.id, ...r })));
  const cl = (S(fd, 'checklist') ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
  if (cl.length) await supabase.from('tm_checklist').insert(cl.map((text, i) => ({ item_id: it!.id, text, sort: i })));
  await history(supabase, it!.id, 'created', null, it!.key);
  await notifyUsers(supabase, [it!.assignee_id], user.id, { event: 'task_assigned', title: `Size atandı: ${it!.key}`, body: title!, link: `/app/tasks/i/${it!.key}` });
  revalidatePath('/app/tasks');
  if (S(fd, 'stay')) back(to, { ok: `${it!.key} oluşturuldu` });
  redirect(`/app/tasks/i/${it!.key}?ok=${encodeURIComponent('Görev oluşturuldu')}`);
}

/** Formdan geçiş (görev detayı). */
export async function transition(fd: FormData) {
  const { supabase, user, profile } = await requireActive();
  const key = S(fd, 'key')!, tid = S(fd, 'transition')!;
  const to = S(fd, 'back') ?? `/app/tasks/i/${key}`;
  const r = await moveCore(supabase, user.id, profile.role, key, tid, S(fd, 'comment'));
  if (r.err) back(to, { err: r.err });
  revalidatePath('/app/tasks');
  back(to, { ok: r.msg ?? 'Güncellendi' });
}

async function moveCore(supabase: any, uid: string, prole: string, key: string, tid: string, comment: string | null) {
  const x = await itemByKey(supabase, key);
  if (!x) return { err: 'Görev bulunamadı' };
  const cat = await loadCatalog(supabase);
  const role = await spaceRole(supabase, x.space, uid, prole);
  return applyTransition(supabase, cat, { item: x.item, space: x.space, uid, role, transitionId: tid, comment });
}

/** Panodan sürükle-bırak: istemci geçişi seçer, sonuç metin olarak döner. */
export async function boardMove(key: string, tid: string, comment: string | null): Promise<{ err?: string; msg?: string }> {
  const { supabase, user, profile } = await requireActive();
  const r = await moveCore(supabase, user.id, profile.role, key, tid, comment);
  if (!r.err) revalidatePath('/app/tasks');
  return r;
}

/** Aynı kolonda sıra (rank). */
export async function boardRank(key: string, rank: number) {
  const { supabase } = await requireActive();
  await supabase.from('tm_items').update({ rank }).eq('key', key);
}

export async function updateItem(fd: FormData) {
  const { supabase, user, profile } = await requireActive();
  const key = S(fd, 'key')!;
  const x = await itemByKey(supabase, key);
  if (!x) back('/app/tasks', { err: 'Görev bulunamadı' });
  const { item, space } = x!;
  const role = await spaceRole(supabase, space, user.id, profile.role);
  if (role === 'viewer') back(`/app/tasks/i/${key}`, { err: 'İzleyici rolü düzenleyemez' });
  const patch: Record<string, any> = {};
  const fields: [string, (v: any) => any][] = [
    ['title', (v) => v], ['description', (v) => v], ['priority', (v) => v ?? 'normal'], ['assignee_id', (v) => v], ['start_date', (v) => v], ['due_date', (v) => v],
  ];
  for (const [k, f] of fields) if (fd.has(k)) { const v = f(S(fd, k)); if ((item as any)[k] !== v) patch[k] = v; }
  if (fd.has('labels')) patch.labels = (S(fd, 'labels') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (fd.has('confidential_set')) patch.confidential = fd.get('confidential') === 'on';
  if (fd.has('estimate_h')) patch.estimate_min = N(fd, 'estimate_h') != null ? Math.round(N(fd, 'estimate_h')! * 60) : null;
  if (S(fd, 'space_id') && S(fd, 'space_id') !== item.space_id) {
    if (!isLeadRole(role)) back(`/app/tasks/i/${key}`, { err: 'Taşıma yalnız alan lideri / yöneticisi' });
    patch.space_id = S(fd, 'space_id');
  }
  if (!Object.keys(patch).length) back(`/app/tasks/i/${key}`, { ok: 'Değişiklik yok' });
  const { data: upd, error } = await supabase.from('tm_items').update(patch).eq('id', item.id).select('key').single();
  if (error) back(`/app/tasks/i/${key}`, { err: why(error.message) });
  for (const k of Object.keys(patch)) if (k !== 'space_id') await history(supabase, item.id, k, (item as any)[k], patch[k]);
  if (patch.space_id) await history(supabase, item.id, 'key', item.key, upd!.key);
  if ('assignee_id' in patch) await notifyUsers(supabase, [patch.assignee_id], user.id, { event: 'task_assigned', title: `Size atandı: ${upd!.key}`, body: item.title, link: `/app/tasks/i/${upd!.key}` });
  revalidatePath('/app/tasks');
  back(`/app/tasks/i/${upd!.key}`, { ok: 'Kaydedildi' });
}

export async function addComment(fd: FormData) {
  const { supabase, user } = await requireActive();
  const key = S(fd, 'key')!, body = S(fd, 'body');
  const x = await itemByKey(supabase, key);
  if (!x || !body) back(`/app/tasks/i/${key}`, { err: 'Yorum boş' });
  const { error } = await supabase.from('tm_comments').insert({ item_id: x!.item.id, body, internal: fd.get('internal') === 'on' });
  if (error) back(`/app/tasks/i/${key}`, { err: why(error.message) });
  await supabase.from('tm_items').update({ updated_at: new Date().toISOString() }).eq('id', x!.item.id);
  // @bahsetme: "@Ad Soyad" geçen aktif kullanıcılara bildirim
  const { data: ppl } = await supabase.from('profiles').select('id, first_name, last_name').eq('status', 'active');
  const men = (ppl ?? []).filter((p: any) => { const n = [p.first_name, p.last_name].filter(Boolean).join(' '); return n && body!.includes('@' + n); }).map((p: any) => p.id);
  const { data: w } = await supabase.from('tm_watchers').select('user_id').eq('item_id', x!.item.id);
  await notifyUsers(supabase, men, user.id, { event: 'task_mention', title: `${x!.item.key} içinde sizden bahsedildi`, body: body!.slice(0, 200), link: `/app/tasks/i/${key}` });
  await notifyUsers(supabase, [x!.item.assignee_id, x!.item.reporter_id, ...(w ?? []).map((r: any) => r.user_id)].filter((u) => !men.includes(u)), user.id, { event: 'task_comment', title: `Yorum: ${x!.item.key}`, body: body!.slice(0, 200), link: `/app/tasks/i/${key}` });
  revalidatePath(`/app/tasks/i/${key}`);
  back(`/app/tasks/i/${key}`, { ok: 'Yorum eklendi' });
}

export async function checklistAdd(fd: FormData) {
  const { supabase } = await requireActive();
  const key = S(fd, 'key')!, text = S(fd, 'text');
  const x = await itemByKey(supabase, key);
  if (!x || !text) back(`/app/tasks/i/${key}`, { err: 'Madde boş' });
  const lines = text!.split('\n').map((t) => t.trim()).filter(Boolean);
  const { count } = await supabase.from('tm_checklist').select('id', { count: 'exact', head: true }).eq('item_id', x!.item.id);
  const { error } = await supabase.from('tm_checklist').insert(lines.map((t, i) => ({ item_id: x!.item.id, text: t, sort: (count ?? 0) + i })));
  if (error) back(`/app/tasks/i/${key}`, { err: error.message });
  revalidatePath(`/app/tasks/i/${key}`);
  back(`/app/tasks/i/${key}`, { ok: 'Eklendi' });
}
export async function checklistToggle(fd: FormData) {
  const { supabase } = await requireActive();
  const id = S(fd, 'id')!, key = S(fd, 'key')!, done = S(fd, 'done') === '1';
  const { error } = await supabase.from('tm_checklist').update({ done }).eq('id', id);
  if (error) back(`/app/tasks/i/${key}`, { err: error.message });
  const x = await itemByKey(supabase, key);
  if (x) { const { data: c } = await supabase.from('tm_checklist').select('text').eq('id', id).single(); await history(supabase, x.item.id, 'checklist', c?.text, done ? 'tamam' : 'açık'); }
  revalidatePath(`/app/tasks/i/${key}`);
  redirect(`/app/tasks/i/${key}`);
}
export async function checklistToSub(fd: FormData) {
  const { supabase, user } = await requireActive();
  const id = S(fd, 'id')!, key = S(fd, 'key')!;
  const x = await itemByKey(supabase, key);
  const { data: c } = await supabase.from('tm_checklist').select('*').eq('id', id).single();
  if (!x || !c) back(`/app/tasks/i/${key}`, { err: 'Bulunamadı' });
  const { data: sub, error } = await supabase.from('tm_items').insert({ space_id: x!.item.space_id, type_code: 'SUB', parent_id: x!.item.id, title: c!.text, status: 'TODO', reporter_id: user.id, assignee_id: c!.assignee_id ?? x!.item.assignee_id }).select('key').single();
  if (error) back(`/app/tasks/i/${key}`, { err: why(error.message) });
  await supabase.from('tm_checklist').delete().eq('id', id);
  back(`/app/tasks/i/${key}`, { ok: `${sub!.key} alt görev oldu` });
}

export async function addLink(fd: FormData) {
  const { supabase } = await requireActive();
  const key = S(fd, 'key')!, other = (S(fd, 'other') ?? '').toUpperCase(), type = S(fd, 'link_type') ?? 'relates', dir = S(fd, 'dir') ?? 'out';
  const [a, b] = await Promise.all([itemByKey(supabase, key), itemByKey(supabase, other)]);
  if (!a || !b) back(`/app/tasks/i/${key}`, { err: `Görev bulunamadı: ${other}` });
  const row = dir === 'in' ? { from_id: b!.item.id, to_id: a!.item.id, link_type: type } : { from_id: a!.item.id, to_id: b!.item.id, link_type: type };
  const { error } = await supabase.from('tm_links').insert(row);
  if (error) back(`/app/tasks/i/${key}`, { err: why(error.message) });
  await history(supabase, a!.item.id, 'link', null, `${type} ${other}`);
  back(`/app/tasks/i/${key}`, { ok: 'Bağlantı eklendi' });
}
export async function removeLink(fd: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('tm_links').delete().eq('id', S(fd, 'id')!);
  back(`/app/tasks/i/${S(fd, 'key')}`, { ok: 'Bağlantı kaldırıldı' });
}
export async function addRecords(fd: FormData) {
  const { supabase } = await requireActive();
  const key = S(fd, 'key')!;
  const x = await itemByKey(supabase, key);
  const recs = parseRecords(S(fd, 'records'));
  if (!x || !recs.length) back(`/app/tasks/i/${key}`, { err: 'Kayıt yazın (örn. WPS:03.02.04, CC:C-3240, PO-2026-0418)' });
  const { error } = await supabase.from('tm_record_links').upsert(recs.map((r) => ({ item_id: x!.item.id, ...r })), { onConflict: 'item_id,record_type,record_ref', ignoreDuplicates: true });
  if (error) back(`/app/tasks/i/${key}`, { err: why(error.message) });
  await history(supabase, x!.item.id, 'record', null, recs.map((r) => `${r.record_type}:${r.record_ref}`).join(', '));
  back(`/app/tasks/i/${key}`, { ok: 'ERP bağlantısı eklendi' });
}
export async function removeRecord(fd: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('tm_record_links').delete().eq('id', S(fd, 'id')!);
  back(`/app/tasks/i/${S(fd, 'key')}`, { ok: 'Kaldırıldı' });
}
export async function toggleWatch(fd: FormData) {
  const { supabase, user } = await requireActive();
  const key = S(fd, 'key')!;
  const x = await itemByKey(supabase, key);
  if (!x) back('/app/tasks', { err: 'Bulunamadı' });
  if (S(fd, 'on') === '1') await supabase.from('tm_watchers').upsert({ item_id: x!.item.id, user_id: user.id }, { ignoreDuplicates: true });
  else await supabase.from('tm_watchers').delete().eq('item_id', x!.item.id).eq('user_id', user.id);
  back(`/app/tasks/i/${key}`, { ok: S(fd, 'on') === '1' ? 'Takip ediliyor' : 'Takip bırakıldı' });
}
export async function setCoAssignees(fd: FormData) {
  const { supabase } = await requireActive();
  const key = S(fd, 'key')!;
  const x = await itemByKey(supabase, key);
  if (!x) back('/app/tasks', { err: 'Bulunamadı' });
  const ids = fd.getAll('co').map(String).filter(Boolean);
  await supabase.from('tm_item_assignees').delete().eq('item_id', x!.item.id);
  if (ids.length) await supabase.from('tm_item_assignees').insert(ids.map((user_id) => ({ item_id: x!.item.id, user_id })));
  await history(supabase, x!.item.id, 'co_assignees', null, String(ids.length));
  back(`/app/tasks/i/${key}`, { ok: 'Eş atananlar güncellendi' });
}

// ───────── Alan ─────────
export async function createSpace(fd: FormData) {
  const { supabase, user } = await requireActive();
  const proj = S(fd, 'project_id'), dept = S(fd, 'department');
  let key = (S(fd, 'key') ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!key && dept) {
    if (proj) { const { data: p } = await supabase.from('projects').select('job_no').eq('id', proj).single(); key = `${String(p?.job_no ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')}-${dept}`; }
    else key = dept;
  }
  if (!key || !S(fd, 'name')) back('/app/tasks/spaces?new=1', { err: 'Anahtar (ya da proje + departman) ve ad zorunlu' });
  const { data: sp, error } = await supabase.from('tm_spaces').insert({
    key, name: S(fd, 'name'), category: S(fd, 'category') ?? (proj ? 'project' : 'central'), project_id: proj, department: dept,
    team_code: S(fd, 'team_code'), lead_id: S(fd, 'lead_id') ?? user.id, description: S(fd, 'description'),
  }).select('id, key').single();
  if (error || !sp) back('/app/tasks/spaces?new=1', { err: why(error?.message ?? 'Kaydedilemedi') });
  await supabase.from('tm_space_members').insert({ space_id: sp!.id, user_id: user.id, role: 'admin' });
  redirect(`/app/tasks/s/${sp!.key}?ok=${encodeURIComponent('Alan açıldı')}`);
}
async function requireSpaceAdmin(supabase: any, uid: string, prole: string, key: string) {
  const { data: space } = await supabase.from('tm_spaces').select('*').eq('key', key).single();
  if (!space) back('/app/tasks/spaces', { err: 'Alan bulunamadı' });
  const role = await spaceRole(supabase, space, uid, prole);
  if (!isLeadRole(role)) back(`/app/tasks/s/${key}/settings`, { err: 'Yalnız alan lideri / yöneticisi' });
  return space as Space;
}
export async function updateSpace(fd: FormData) {
  const { supabase, user, profile } = await requireActive();
  const key = S(fd, 'key')!;
  const sp = await requireSpaceAdmin(supabase, user.id, profile.role, key);
  const wip: Record<string, number> = {};
  for (const [k, v] of Array.from(fd.entries())) if (k.startsWith('wip_') && String(v).trim()) wip[k.slice(4)] = Number(v);
  const { error } = await supabase.from('tm_spaces').update({
    name: S(fd, 'name') ?? sp.name, lead_id: S(fd, 'lead_id'), team_code: S(fd, 'team_code'), description: S(fd, 'description'), wip, cycles: fd.get('cycles') === 'on',
  }).eq('id', sp.id);
  if (error) back(S(fd, 'back') ?? `/app/tasks/s/${key}/settings`, { err: why(error.message) });
  back(S(fd, 'back') ?? `/app/tasks/s/${key}/settings`, { ok: 'Kaydedildi' });
}
export async function setMember(fd: FormData) {
  const { supabase, user, profile } = await requireActive();
  const key = S(fd, 'key')!, uid = S(fd, 'user_id'), role = S(fd, 'role');
  const sp = await requireSpaceAdmin(supabase, user.id, profile.role, key);
  if (!uid) back(S(fd, 'back') ?? `/app/tasks/s/${key}/settings`, { err: 'Kişi seçin' });
  if (role === 'remove') await supabase.from('tm_space_members').delete().eq('space_id', sp.id).eq('user_id', uid!);
  else await supabase.from('tm_space_members').upsert({ space_id: sp.id, user_id: uid, role: role ?? 'member' });
  back(S(fd, 'back') ?? `/app/tasks/s/${key}/settings`, { ok: 'Üyelik güncellendi' });
}

// ───────── Tekrar eden görevler ─────────
export async function saveRecurrence(fd: FormData) {
  const { supabase } = await requireActive();
  const id = S(fd, 'id');
  const days = fd.getAll('wd').map(String).sort().join('') || '12345';
  const row = {
    space_id: S(fd, 'space_id'), title: S(fd, 'title'), description: S(fd, 'description'), type_code: S(fd, 'type_code') ?? 'TSK', assignee_id: S(fd, 'assignee_id'),
    checklist: (S(fd, 'checklist') ?? '').split('\n').map((x) => x.trim()).filter(Boolean), freq: S(fd, 'freq') ?? 'daily', weekdays: days,
    at_time: S(fd, 'at_time') ?? '08:00', due_days: N(fd, 'due_days') ?? 0, mode: S(fd, 'mode') ?? 'on_schedule', active: fd.get('active') !== 'off',
  };
  if (!row.space_id || !row.title) back(S(fd, 'back') ?? '/app/tasks/admin?tab=automation', { err: 'Alan ve başlık zorunlu' });
  const { error } = id ? await supabase.from('tm_recurrences').update(row).eq('id', id) : await supabase.from('tm_recurrences').insert(row);
  if (error) back(S(fd, 'back') ?? '/app/tasks/admin?tab=automation', { err: why(error.message) });
  back(S(fd, 'back') ?? '/app/tasks/admin?tab=automation', { ok: id ? 'Kural güncellendi' : 'Kural eklendi' });
}
export async function recurrenceToggle(fd: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('tm_recurrences').update({ active: S(fd, 'active') === '1' }).eq('id', S(fd, 'id')!);
  back(S(fd, 'back') ?? '/app/tasks/admin?tab=automation', { ok: 'Güncellendi' });
}
export async function recurrenceRunNow(fd: FormData) {
  const { supabase } = await requireActive();
  const { data: r } = await supabase.from('tm_recurrences').select('*').eq('id', S(fd, 'id')!).single();
  if (!r) back(S(fd, 'back') ?? '/app/tasks/admin?tab=automation', { err: 'Bulunamadı' });
  const it = await spawnFromRecurrence(supabase, { ...r, last_run: null }, todayTR());
  back(S(fd, 'back') ?? '/app/tasks/admin?tab=automation', it ? { ok: `${it.key} açıldı` } : { err: 'Bugün için zaten açılmış olabilir' });
}

// ───────── Toplantılar ─────────
export async function createMeeting(fd: FormData) {
  const { supabase } = await requireActive();
  const { data: num } = await supabase.rpc('tm_next_meeting');
  const { data: m, error } = await supabase.from('tm_meetings').insert({
    space_id: S(fd, 'space_id'), number: num ?? `MTG-${Date.now()}`, title: S(fd, 'title'), meeting_date: S(fd, 'meeting_date') ?? todayTR(), attendees: S(fd, 'attendees'), notes: S(fd, 'notes'),
  }).select('number').single();
  if (error || !m) back(S(fd, 'back') ?? '/app/tasks/meetings', { err: why(error?.message ?? 'Kaydedilemedi') });
  back(S(fd, 'back') ?? '/app/tasks/meetings', { m: m!.number, ok: 'Toplantı açıldı; aksiyonları ekleyin' });
}

// ───────── Vekâlet (delegations tablosu ortak) ─────────
export async function saveDelegationTM(fd: FormData) {
  const { supabase } = await requireActive();
  const row = { from_user: S(fd, 'from_user'), to_user: S(fd, 'to_user'), start_date: S(fd, 'start_date'), end_date: S(fd, 'end_date'), reason: S(fd, 'reason') ?? 'izin', handover_note: S(fd, 'handover_note') };
  if (!row.from_user || !row.to_user || !row.start_date || !row.end_date) back(S(fd, 'back') ?? '/app/tasks/personal', { err: 'Devreden, devralan ve tarihler zorunlu' });
  if (row.from_user === row.to_user) back(S(fd, 'back') ?? '/app/tasks/personal', { err: 'Devreden ve devralan aynı kişi olamaz' });
  const { error } = await supabase.from('delegations').insert(row);
  if (error) back(S(fd, 'back') ?? '/app/tasks/personal', { err: why(error.message) });
  await notifyUsers(supabase, [row.to_user], '', { event: 'task_delegation', title: 'Size vekâlet verildi', body: `${row.start_date} – ${row.end_date}`, link: '/app/tasks/personal' });
  back(S(fd, 'back') ?? '/app/tasks/personal', { ok: 'Vekâlet başladı: onay adımları bu sürede vekile düşer' });
}
export async function closeDelegationTM(fd: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('delegations').update({ status: S(fd, 'status') ?? 'done' }).eq('id', S(fd, 'id')!);
  back(S(fd, 'back') ?? '/app/tasks/personal', { ok: 'Güncellendi' });
}

// ───────── Kayıtlı filtre ─────────
export async function saveFilter(fd: FormData) {
  const { supabase } = await requireActive();
  const name = S(fd, 'name'), tql = S(fd, 'tql');
  if (!name || !tql) back(`/app/tasks/search?q=${encodeURIComponent(tql ?? '')}`, { err: 'Ad ve sorgu zorunlu' });
  const { error } = await supabase.from('tm_filters').insert({ name, tql, shared: fd.get('shared') === 'on' });
  if (error) back(`/app/tasks/search?q=${encodeURIComponent(tql!)}`, { err: why(error.message) });
  back(`/app/tasks/search?q=${encodeURIComponent(tql!)}`, { ok: 'Filtre kaydedildi' });
}
export async function deleteFilter(fd: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('tm_filters').delete().eq('id', S(fd, 'id')!);
  await supabase.from('tm_stars').delete().eq('kind', 'filter').eq('ref', S(fd, 'id')!);
  revalidatePath('/app', 'layout');
  back(S(fd, 'back') ?? '/app/tasks/search', { ok: 'Filtre silindi' });
}

// ───────── Yıldız (Starred) ─────────
export async function toggleStar(fd: FormData) {
  const { supabase, user } = await requireActive();
  const kind = S(fd, 'kind')!, ref = S(fd, 'ref')!, to = S(fd, 'back') ?? '/app/tasks';
  const { data } = await supabase.from('tm_stars').select('ref').eq('user_id', user.id).eq('kind', kind).eq('ref', ref).maybeSingle();
  if (data) await supabase.from('tm_stars').delete().eq('user_id', user.id).eq('kind', kind).eq('ref', ref);
  else await supabase.from('tm_stars').insert({ kind, ref });
  revalidatePath('/app', 'layout');
  redirect(to);
}

// ───────── Pano ayarları (Board settings) ─────────
async function boardFor(supabase: any, id: string, uid: string, prole: string) {
  const { data: b } = await supabase.from('tm_boards').select('*').eq('id', id).maybeSingle();
  if (!b) return null;
  const { data: sp } = b.space_id ? await supabase.from('tm_spaces').select('*').eq('id', b.space_id).maybeSingle() : { data: null };
  const { canEditBoard } = await import('@/lib/tasks-server');
  return { b, sp, can: await canEditBoard(supabase, b, sp, uid, prole) };
}
const J = (fd: FormData, k: string) => { try { return JSON.parse(String(fd.get(k) ?? '')); } catch { return null; } };

export async function saveBoard(fd: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = S(fd, 'id')!, tab = S(fd, 'tab') ?? 'details', to = S(fd, 'back') ?? '/app/tasks';
  const x = await boardFor(supabase, id, user.id, profile.role);
  if (!x) back(to, { err: 'Pano bulunamadı' });
  if (!x!.can) back(to, { err: 'Pano ayarını yalnız pano yöneticisi, alan lideri ya da site yöneticisi değiştirebilir.' });
  const patch: Record<string, any> = {};
  if (tab === 'details') {
    patch.name = S(fd, 'name') ?? x!.b.name;
    patch.filter = S(fd, 'filter') ?? '';
    patch.admins = fd.getAll('admins').map(String).filter(Boolean);
    const { parseTql } = await import('@/lib/tasks');
    const p = parseTql(patch.filter);
    if (p.error) back(to, { err: `Filtre: ${p.error}` });
    if (!patch.admins.length) back(to, { err: 'Panonun en az bir yöneticisi olmalı.' });
  }
  if (tab === 'working-days') {
    patch.working_days = { tz: S(fd, 'tz') ?? 'Europe/Istanbul', days: fd.getAll('days').map(Number), off: (S(fd, 'off') ?? '').split(/[\s,]+/).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort() };
  }
  if (tab === 'estimation') patch.estimation = S(fd, 'estimation') ?? 'none';
  if (tab === 'columns') {
    const cols = J(fd, 'columns');
    if (!Array.isArray(cols) || !cols.length) back(to, { err: 'En az bir kolon olmalı.' });
    patch.columns = cols.map((c: any) => ({ name: String(c.name || 'Kolon').slice(0, 40), statuses: (c.statuses ?? []).map(String), min: c.min === '' || c.min == null ? null : Number(c.min), max: c.max === '' || c.max == null ? null : Number(c.max) }));
    patch.constraint_type = S(fd, 'constraint_type') ?? 'none';
    patch.hide_done_days = Number(S(fd, 'hide_done_days') ?? 14);
  }
  if (tab === 'swimlanes') { patch.swimlane = S(fd, 'swimlane') ?? 'none'; patch.swimlane_queries = J(fd, 'swimlane_queries') ?? []; }
  if (tab === 'card-colors') { patch.card_color = S(fd, 'card_color') ?? 'none'; patch.card_colors = J(fd, 'card_colors') ?? []; }
  if (tab === 'card-layout') { patch.card_fields = fd.getAll('card_fields').map(String).slice(0, 3); patch.days_in_column = fd.get('days_in_column') === 'on'; }
  if (tab === 'quick-filters') patch.quick_filters = (J(fd, 'quick_filters') ?? []).filter((q: any) => q?.name && q?.tql);
  const { error } = await supabase.from('tm_boards').update(patch).eq('id', id);
  if (error) back(to, { err: why(error.message) });
  revalidatePath('/app/tasks');
  back(to, { ok: 'Pano ayarı kaydedildi' });
}

// ───────── Filtre (Jira: Save filter) ─────────
export async function saveFilterV2(fd: FormData) {
  const { supabase } = await requireActive();
  const name = S(fd, 'name'), tql = S(fd, 'tql'), to = S(fd, 'back') ?? '/app/tasks/filters';
  if (!name || !tql) back(to, { err: 'Ad ve sorgu zorunlu' });
  const { data, error } = await supabase.from('tm_filters').insert({ name, tql, description: S(fd, 'description'), shared: fd.get('shared') === 'on' }).select('id').single();
  if (error) back(to, { err: why(error.message) });
  if (fd.get('star') === 'on') await supabase.from('tm_stars').insert({ kind: 'filter', ref: data!.id });
  revalidatePath('/app', 'layout');
  back(to, { ok: 'Filtre kaydedildi' });
}

// ───────── İş tipi hiyerarşisi (Jira: Work type hierarchy) · yalnız site yöneticisi ─────────
async function requireAdmin() {
  const x = await requireActive();
  if (x.profile.role !== 'admin') back('/app/tasks/admin?tab=hierarchy', { err: 'Yalnız site yöneticisi' });
  return x;
}
export async function saveHierarchy(fd: FormData) {
  const { supabase } = await requireAdmin();
  const to = '/app/tasks/admin?tab=hierarchy';
  const { data: lv } = await supabase.from('tm_levels').select('level, name');
  const { data: ty } = await supabase.from('tm_work_types').select('code, level');
  for (const l of lv ?? []) {
    const n = S(fd, `name_${l.level}`);
    if (n && n !== l.name) await supabase.from('tm_levels').update({ name: n }).eq('level', l.level);
  }
  // Tip seviyesi değişiyorsa: o tipteki işlerin mevcut üst/alt bağları kurala uymalı
  const errs: string[] = [];
  for (const t of ty ?? []) {
    const v = S(fd, `lvl_${t.code}`);
    if (v == null || Number(v) === t.level) continue;
    const nl = Number(v);
    if (t.code === 'SUB' && nl !== -1) { errs.push('SUB alt görev seviyesinde kalmalı'); continue; }
    const { count: up } = await supabase.from('tm_items').select('id', { count: 'exact', head: true }).eq('type_code', t.code).not('parent_id', 'is', null);
    const { data: own } = await supabase.from('tm_items').select('id').eq('type_code', t.code).limit(5000);
    const ids = (own ?? []).map((x: any) => x.id);
    const { count: kids } = ids.length ? await supabase.from('tm_items').select('id', { count: 'exact', head: true }).in('parent_id', ids) : { count: 0 };
    if ((up ?? 0) > 0 || (kids ?? 0) > 0) { errs.push(`${t.code}: bu tipte üst ya da alt işe bağlı kayıtlar var; önce bağları kaldırın`); continue; }
    const { error } = await supabase.from('tm_work_types').update({ level: nl }).eq('code', t.code);
    if (error) errs.push(`${t.code}: ${why(error.message)}`);
  }
  revalidatePath('/app/tasks');
  if (errs.length) back(to, { err: errs.join(' · ') });
  back(to, { ok: 'Hiyerarşi kaydedildi' });
}
export async function addLevel(fd: FormData) {
  const { supabase } = await requireAdmin();
  const { data: lv } = await supabase.from('tm_levels').select('level').order('level', { ascending: false }).limit(1);
  const next = (lv?.[0]?.level ?? 1) + 1;
  const { error } = await supabase.from('tm_levels').insert({ level: next, name: S(fd, 'name') ?? `Seviye ${next}` });
  if (error) back('/app/tasks/admin?tab=hierarchy', { err: why(error.message) });
  back('/app/tasks/admin?tab=hierarchy', { ok: `Seviye ${next} eklendi; bu seviyeye bir iş tipi atayın` });
}
export async function removeLevel(fd: FormData) {
  const { supabase } = await requireAdmin();
  const lvl = Number(S(fd, 'level'));
  if (lvl <= 1) back('/app/tasks/admin?tab=hierarchy', { err: 'Alt görev, standart iş ve epic seviyeleri kaldırılamaz' });
  const { data: top } = await supabase.from('tm_levels').select('level').order('level', { ascending: false }).limit(1);
  if (top?.[0]?.level !== lvl) back('/app/tasks/admin?tab=hierarchy', { err: 'Yalnız en üst seviye kaldırılabilir' });
  const { count } = await supabase.from('tm_work_types').select('code', { count: 'exact', head: true }).eq('level', lvl);
  if ((count ?? 0) > 0) back('/app/tasks/admin?tab=hierarchy', { err: 'Bu seviyede iş tipi var; önce başka seviyeye taşıyın' });
  await supabase.from('tm_levels').delete().eq('level', lvl);
  back('/app/tasks/admin?tab=hierarchy', { ok: 'Seviye kaldırıldı' });
}
export async function saveWorkType(fd: FormData) {
  const { supabase } = await requireAdmin();
  const to = '/app/tasks/admin?tab=types';
  const code = (S(fd, 'code') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const isNew = fd.get('new') === '1';
  const row = { name: S(fd, 'name'), workflow_code: S(fd, 'workflow_code') ?? 'STANDARD' } as Record<string, any>;
  if (!code || !row.name) back(to, { err: 'Kod ve ad zorunlu' });
  if (isNew) {
    const { data: mx } = await supabase.from('tm_work_types').select('sort').order('sort', { ascending: false }).limit(1);
    const { error } = await supabase.from('tm_work_types').insert({ code, ...row, level: Number(S(fd, 'level') ?? 0), sort: (mx?.[0]?.sort ?? 0) + 10 });
    if (error) back(to, { err: why(error.message) });
  } else {
    const { error } = await supabase.from('tm_work_types').update(row).eq('code', code);
    if (error) back(to, { err: why(error.message) });
  }
  revalidatePath('/app/tasks');
  back(to, { ok: isNew ? `${code} eklendi` : `${code} güncellendi` });
}
