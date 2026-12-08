'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { loadCost, loadRevenue, rollup, totals, wip, ADJ_TR, thisMonth, billingCalc, billingOpts, escalationCalc, type EscW } from '@/lib/finance';

const R = (...p: string[]) => p.forEach((x) => revalidatePath(x));
const now = () => new Date().toISOString();
async function nextNo(supabase: any, project: string, prefix: string, width = 4) {
  const { data, error } = await supabase.rpc('fin_next', { p_project: project, p_prefix: prefix, p_width: width });
  if (error) fail(error.message);
  return data as string;
}
/** Formdaki tekrarlı satırlar: wps_0, amount_0 … */
function rows(f: FormData, keys: string[], max = 12) {
  const out: Record<string, string | number | null>[] = [];
  for (let i = 0; i < max; i++) {
    const r: Record<string, string | number | null> = {};
    for (const k of keys) { const raw = str(f, `${k}_${i}`); r[k] = /amount|rom_|revenue|cost_amount|qty|price/.test(k) ? num(f, `${k}_${i}`) : raw; }
    if (r.wps_code) out.push(r);
  }
  return out;
}
const sod = (userId: string, createdBy: string | null | undefined, what: string) => { if (createdBy && createdBy === userId) fail(`Görevler ayrılığı: ${what} hazırlayan onaylayamaz.`); };

// ───────── Ayarlar ve bütçe kilidi ─────────
export async function saveFinSettings(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!;
  const { error } = await supabase.from('fin_settings').upsert({ project_id, currency: str(f, 'currency') ?? 'TRY', contingency_wps: str(f, 'contingency_wps'), client_name: str(f, 'client_name'), retention_pct: num(f, 'retention_pct') ?? 5, advance_pct: num(f, 'advance_pct') ?? 0, vat_pct: num(f, 'vat_pct') ?? 20, updated_at: now() });
  if (error) fail(error.message);
  R('/app/maliyet/ayarlar');
}
/** Firma geneli raporlama para birimi (C-17) — yalnız admin. */
export async function saveCompanyCurrency(f: FormData) {
  const { supabase, profile } = await requireActive();
  if (profile.role !== 'admin') fail('Firma raporlama para birimini yalnız admin değiştirir.');
  const cur = (str(f, 'reporting_currency') ?? '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(cur)) fail('Para birimi 3 harfli ISO kodu olmalı (EUR, USD…).');
  const fx_mode = str(f, 'fx_mode') === 'period' ? 'period' : 'current';
  const { error } = await supabase.from('fin_company_settings').upsert({ id: true, reporting_currency: cur, fx_mode, updated_at: now() }, { onConflict: 'org_id,id' });
  if (error) fail(error.message);
  R('/app/maliyet/ayarlar');
}
export async function setBudgetLock(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const project_id = str(f, 'project_id')!, lock = str(f, 'lock') === '1';
  if (!lock && profile.role !== 'admin') fail('Bütçe kilidini yalnız admin açabilir.');
  const { error } = await supabase.from('fin_settings').upsert({ project_id, budget_locked: lock, locked_at: lock ? now() : null, locked_by: lock ? user.id : null, updated_at: now() });
  if (error) fail(error.message);
  R('/app/maliyet/butce', '/app/maliyet');
}

// ───────── Bütçe değişikliği (BCH) ─────────
export async function createBudgetChange(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, kind = str(f, 'kind') ?? 'transfer';
  const lines = rows(f, ['wps_code', 'cost_type', 'amount', 'note']).filter((l) => Number(l.amount));
  if (!str(f, 'title')) fail('Başlık zorunlu.');
  if (!lines.length) fail('En az bir satır (WPS + tutar) girin.');
  const sum = lines.reduce((a, l) => a + Number(l.amount), 0);
  if ((kind === 'transfer' || kind === 'contingency') && Math.abs(sum) > 0.5) fail(`Transfer ve yedek akçe kullanımında satırların toplamı 0 olmalı (şu an ${sum.toLocaleString('tr-TR')}).`);
  const number = await nextNo(supabase, project_id, 'BCH');
  const { data, error } = await supabase.from('fin_budget_changes').insert({ project_id, number, title: str(f, 'title'), kind, reason: str(f, 'reason'), event_id: str(f, 'event_id'), status: str(f, 'submit') ? 'pending' : 'draft' }).select('id').single();
  if (error) fail(error.message);
  const { error: e2 } = await supabase.from('fin_budget_change_lines').insert(lines.map((l) => ({ change_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type || null, amount: l.amount, note: l.note })));
  if (e2) fail(e2.message);
  R('/app/maliyet/butce', '/app/maliyet');
  redirect(`/app/maliyet/butce?p=${project_id}&sekme=degisiklik`);
}
export async function setBudgetChangeStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: c } = await supabase.from('fin_budget_changes').select('status, created_by').eq('id', id).single();
  if (!c) fail('Kayıt yok.');
  if (to === 'approved') { if (c!.status !== 'pending') fail('Yalnız onay bekleyen değişiklik onaylanır.'); sod(user.id, c!.created_by, 'bütçe değişikliğini'); }
  const patch: any = { status: to };
  if (to === 'approved') { patch.approved_by = user.id; patch.approved_at = now(); }
  const { error } = await supabase.from('fin_budget_changes').update(patch).eq('id', id);
  if (error) fail(error.message);
  R('/app/maliyet/butce', '/app/maliyet', '/app/maliyet/genel');
}

// ───────── Değişiklik olayı (CE) ─────────
export async function createChangeEvent(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!;
  if (!str(f, 'title')) fail('Başlık zorunlu.');
  const number = await nextNo(supabase, project_id, 'CE');
  const { data, error } = await supabase.from('fin_change_events').insert({ project_id, number, title: str(f, 'title'), origin: str(f, 'origin') ?? 'SITE', origin_ref: str(f, 'origin_ref'), scope: str(f, 'scope') ?? 'tbd', ce_type: str(f, 'ce_type') ?? 'owner_change', description: str(f, 'description') }).select('id').single();
  if (error) fail(error.message);
  const lines = rows(f, ['wps_code', 'cost_type', 'description', 'po_id', 'rom_cost', 'rom_revenue']);
  if (lines.length) await supabase.from('fin_change_event_lines').insert(lines.map((l) => ({ event_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type || null, description: l.description, po_id: l.po_id || null, rom_cost: l.rom_cost ?? 0, rom_revenue: l.rom_revenue ?? 0 })));
  redirect(`/app/maliyet/degisiklik/${data!.id}`);
}
export async function saveEventLine(f: FormData) {
  const { supabase } = await requireActive();
  const event_id = str(f, 'event_id')!, id = str(f, 'id');
  if (str(f, 'delete') && id) { await supabase.from('fin_change_event_lines').delete().eq('id', id); R(`/app/maliyet/degisiklik/${event_id}`); return; }
  const row = { event_id, wps_code: str(f, 'wps_code'), cost_type: str(f, 'cost_type'), description: str(f, 'description'), po_id: str(f, 'po_id'), rom_cost: num(f, 'rom_cost') ?? 0, rom_revenue: num(f, 'rom_revenue') ?? 0 };
  if (!row.wps_code) fail('WPS zorunlu.');
  const { error } = id ? await supabase.from('fin_change_event_lines').update(row).eq('id', id) : await supabase.from('fin_change_event_lines').insert(row);
  if (error) fail(error.message);
  R(`/app/maliyet/degisiklik/${event_id}`, '/app/maliyet/degisiklik');
}
export async function updateChangeEvent(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const patch: any = {};
  for (const k of ['title', 'origin', 'origin_ref', 'scope', 'ce_type', 'description', 'status']) { const v = str(f, k); if (v !== null) patch[k] = v; }
  const { error } = await supabase.from('fin_change_events').update(patch).eq('id', id);
  if (error) fail(error.message);
  R(`/app/maliyet/degisiklik/${id}`, '/app/maliyet/degisiklik');
}
/** Olaydan işveren değişikliği (PCO): kapsam dışı satırlar gelir + maliyetle; kapsam içi olay işverene gitmez. */
export async function createPcoFromEvent(f: FormData) {
  const { supabase } = await requireActive();
  const event_id = str(f, 'event_id')!;
  const { data: ev } = await supabase.from('fin_change_events').select('*, fin_change_event_lines(*)').eq('id', event_id).single();
  if (!ev) fail('Olay yok.');
  if (ev!.scope === 'in') fail('Kapsam içi olay işverene fiyatlanmaz; bütçe değişikliği (BCH) ya da taşeron değişikliği (CCO) açın.');
  const contract_id = str(f, 'contract_id') ?? (await supabase.from('fin_prime_contracts').select('id').eq('project_id', ev!.project_id).order('number').limit(1).maybeSingle()).data?.id;
  if (!contract_id) fail('Önce Sözleşmeler sayfasından işveren sözleşmesi tanımlayın.');
  const number = await nextNo(supabase, ev!.project_id, 'PCO');
  const { data, error } = await supabase.from('fin_prime_cos').insert({ project_id: ev!.project_id, contract_id, event_id, number, title: ev!.title }).select('id').single();
  if (error) fail(error.message);
  const ls = (ev!.fin_change_event_lines ?? []) as any[];
  if (ls.length) await supabase.from('fin_prime_co_lines').insert(ls.map((l) => ({ co_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type, description: l.description, revenue_amount: l.rom_revenue, cost_amount: l.rom_cost })));
  R(`/app/maliyet/degisiklik/${event_id}`, '/app/maliyet/sozlesmeler');
  redirect(`/app/maliyet/sozlesmeler?p=${ev!.project_id}&co=${data!.id}`);
}
/** Olaydan taşeron/tedarikçi değişikliği (CCO): seçilen sözleşmeye bağlı satırlar (yoksa tüm satırlar). */
export async function createCcoFromEvent(f: FormData) {
  const { supabase } = await requireActive();
  const event_id = str(f, 'event_id')!, po_id = str(f, 'po_id');
  if (!po_id) fail('Sözleşme / sipariş seçin.');
  const { data: ev } = await supabase.from('fin_change_events').select('*, fin_change_event_lines(*)').eq('id', event_id).single();
  if (!ev) fail('Olay yok.');
  const all = (ev!.fin_change_event_lines ?? []) as any[];
  const ls = all.some((l) => l.po_id === po_id) ? all.filter((l) => l.po_id === po_id) : all.filter((l) => !l.po_id);
  const number = await nextNo(supabase, ev!.project_id, 'CCO');
  const { data, error } = await supabase.from('fin_commitment_cos').insert({ project_id: ev!.project_id, po_id, event_id, number, title: ev!.title }).select('id').single();
  if (error) fail(error.message);
  if (ls.length) await supabase.from('fin_commitment_co_lines').insert(ls.map((l) => ({ co_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type, description: l.description, amount: l.rom_cost })));
  R(`/app/maliyet/degisiklik/${event_id}`, '/app/maliyet/sozlesmeler');
  redirect(`/app/maliyet/sozlesmeler?p=${ev!.project_id}&sekme=taahhut&cco=${data!.id}`);
}
/** Olaydan bütçe değişikliği: kapsam içi / yedek akçe — satırların maliyeti yedek akçe WPS'inden aktarılır. */
export async function createBchFromEvent(f: FormData) {
  const { supabase } = await requireActive();
  const event_id = str(f, 'event_id')!;
  const { data: ev } = await supabase.from('fin_change_events').select('*, fin_change_event_lines(*)').eq('id', event_id).single();
  if (!ev) fail('Olay yok.');
  const { data: st } = await supabase.from('fin_settings').select('contingency_wps').eq('project_id', ev!.project_id).maybeSingle();
  const ls = ((ev!.fin_change_event_lines ?? []) as any[]).filter((l) => Number(l.rom_cost));
  if (!ls.length) fail('Olayda maliyet tutarı olan satır yok.');
  const fromCont = !!st?.contingency_wps && ev!.scope !== 'out';
  const number = await nextNo(supabase, ev!.project_id, 'BCH');
  const { data, error } = await supabase.from('fin_budget_changes').insert({ project_id: ev!.project_id, number, title: `${ev!.number} · ${ev!.title}`, kind: fromCont ? 'contingency' : 'scope', reason: `Değişiklik olayı ${ev!.number}`, event_id, status: 'draft' }).select('id').single();
  if (error) fail(error.message);
  const lines = ls.map((l) => ({ change_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type, amount: l.rom_cost, note: l.description }));
  if (fromCont) lines.push({ change_id: data!.id, wps_code: st!.contingency_wps!, cost_type: null, amount: -ls.reduce((a, l) => a + Number(l.rom_cost), 0), note: 'Yedek akçeden' });
  await supabase.from('fin_budget_change_lines').insert(lines);
  redirect(`/app/maliyet/butce?p=${ev!.project_id}&sekme=degisiklik`);
}

// ───────── İşveren sözleşmesi, SOV, PCO ─────────
export async function savePrimeContract(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  // fiyat farkı ağırlıkları: her satır "kod;ad;ağırlık;temel endeks"
  const weights: EscW[] = String(f.get('escalation_weights') ?? '').split(/\r?\n/).map((l) => l.split(/\t|;/).map((x) => x.trim())).filter((c) => c[0])
    .map(([code, name, w, b]) => ({ code, name: name || code, weight: Number(String(w ?? '').replace(',', '.')), base: Number(String(b ?? '').replace(/\s/g, '').replace(',', '.')) }));
  const escOn = f.get('escalation_enabled') === 'on';
  if (escOn) {
    if (!weights.length) fail('Fiyat farkı açıkken en az bir endeks satırı girin (kod;ad;ağırlık;temel endeks).');
    if (weights.some((w) => !(w.weight > 0) || !(w.base > 0))) fail('Her endeks satırında ağırlık ve temel endeks pozitif olmalı.');
    const sw = weights.reduce((a, w) => a + w.weight, 0);
    if (Math.abs(sw - 1) > 0.001) fail(`Endeks ağırlıklarının toplamı 1 olmalı (şu an ${sw.toFixed(3)}).`);
  }
  const row = { project_id: str(f, 'project_id'), number: str(f, 'number') ?? 'PC-01', title: str(f, 'title') ?? 'Ana sözleşme', client_name: str(f, 'client_name'), currency: str(f, 'currency') ?? 'TRY', retention_pct: num(f, 'retention_pct') ?? 5, advance_amount: num(f, 'advance_amount') ?? 0, vat_pct: num(f, 'vat_pct') ?? 20, payment_days: num(f, 'payment_days') ?? 30, start_date: str(f, 'start_date'), end_date: str(f, 'end_date'),
    escalation_enabled: escOn, escalation_b: num(f, 'escalation_b') ?? 0.9, escalation_weights: weights, withholding_enabled: f.get('withholding_enabled') === 'on', withholding_pct: num(f, 'withholding_pct') ?? 3,
    vat_wh_enabled: f.get('vat_wh_enabled') === 'on', vat_wh_num: num(f, 'vat_wh_num') ?? 4, vat_wh_den: num(f, 'vat_wh_den') ?? 10 };
  if (row.vat_wh_enabled && !(row.vat_wh_den > 0 && row.vat_wh_num >= 0 && row.vat_wh_num <= row.vat_wh_den)) fail('KDV tevkifat oranı pay/payda olarak girilmeli (ör. 4/10).');
  const { error } = id ? await supabase.from('fin_prime_contracts').update(row).eq('id', id) : await supabase.from('fin_prime_contracts').insert(row);
  if (error) fail(error.message);
  R('/app/maliyet/sozlesmeler');
}
export async function saveSovLine(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), contract_id = str(f, 'contract_id')!;
  if (str(f, 'delete') && id) {
    const { count } = await supabase.from('fin_client_billing_lines').select('id', { count: 'exact', head: true }).eq('sov_id', id).gt('cum_pct', 0);
    if (count) fail('Bu SOV satırı hakedişte kullanıldı; silinemez.');
    await supabase.from('fin_prime_sov').delete().eq('id', id); R('/app/maliyet/sozlesmeler'); return;
  }
  const qty = num(f, 'qty'), up = num(f, 'unit_price');
  const amount = num(f, 'amount') ?? (qty !== null && up !== null ? qty * up : 0);
  const row = { contract_id, code: str(f, 'code'), description: str(f, 'description'), wps_code: str(f, 'wps_code'), qty, unit: str(f, 'unit'), unit_price: up, amount, sort: num(f, 'sort') ?? 0 };
  if (!row.code || !row.description) fail('Kod ve açıklama zorunlu.');
  const { error } = id ? await supabase.from('fin_prime_sov').update(row).eq('id', id) : await supabase.from('fin_prime_sov').insert(row);
  if (error) fail(error.message);
  R('/app/maliyet/sozlesmeler');
}
export async function createPco(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, contract_id = str(f, 'contract_id');
  if (!contract_id || !str(f, 'title')) fail('Sözleşme ve başlık zorunlu.');
  const number = await nextNo(supabase, project_id, 'PCO');
  const { data, error } = await supabase.from('fin_prime_cos').insert({ project_id, contract_id, number, title: str(f, 'title'), schedule_days: num(f, 'schedule_days') ?? 0 }).select('id').single();
  if (error) fail(error.message);
  const ls = rows(f, ['wps_code', 'cost_type', 'description', 'revenue_amount', 'cost_amount']);
  if (ls.length) await supabase.from('fin_prime_co_lines').insert(ls.map((l) => ({ co_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type || null, description: l.description, revenue_amount: l.revenue_amount ?? 0, cost_amount: l.cost_amount ?? 0 })));
  redirect(`/app/maliyet/sozlesmeler?p=${project_id}&co=${data!.id}`);
}
export async function saveCoLine(f: FormData) {
  const { supabase } = await requireActive();
  const kind = str(f, 'kind'), co_id = str(f, 'co_id')!, id = str(f, 'id');
  const tbl = kind === 'cco' ? 'fin_commitment_co_lines' : 'fin_prime_co_lines';
  const head = kind === 'cco' ? 'fin_commitment_cos' : 'fin_prime_cos';
  const { data: h } = await supabase.from(head).select('status').eq('id', co_id).single();
  if (h && !['draft'].includes(h.status)) fail('Yalnız taslak değişiklik düzenlenir.');
  if (str(f, 'delete') && id) { await supabase.from(tbl).delete().eq('id', id); R('/app/maliyet/sozlesmeler'); return; }
  const row: any = { co_id, wps_code: str(f, 'wps_code'), cost_type: str(f, 'cost_type'), description: str(f, 'description') };
  if (kind === 'cco') row.amount = num(f, 'amount') ?? 0; else { row.revenue_amount = num(f, 'revenue_amount') ?? 0; row.cost_amount = num(f, 'cost_amount') ?? 0; }
  if (!row.wps_code) fail('WPS zorunlu.');
  const { error } = id ? await supabase.from(tbl).update(row).eq('id', id) : await supabase.from(tbl).insert(row);
  if (error) fail(error.message);
  R('/app/maliyet/sozlesmeler');
}
/** PCO durumu: taslak → sunuldu → (pazarlık) → onaylandı / reddedildi. Onayda gelir satırları SOV'a eklenir (hakedişte faturalanır). */
export async function setPcoStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: c } = await supabase.from('fin_prime_cos').select('*, fin_prime_co_lines(*)').eq('id', id).single();
  if (!c) fail('Kayıt yok.');
  const patch: any = { status: to };
  if (to === 'submitted') patch.submitted_at = now();
  if (to === 'approved') {
    if (!['submitted', 'pending'].includes(c!.status)) fail('Önce işverene sunun.');
    patch.approved_at = now(); patch.approved_by = user.id;
    const ls = ((c!.fin_prime_co_lines ?? []) as any[]).filter((l) => Number(l.revenue_amount));
    if (ls.length) await supabase.from('fin_prime_sov').insert(ls.map((l, i) => ({ contract_id: c!.contract_id, co_id: id, code: `${c!.number}.${i + 1}`, description: l.description ?? c!.title, wps_code: l.wps_code, amount: l.revenue_amount, sort: 1000 + i })));
  }
  if (c!.status === 'approved' && to !== 'approved') {
    const { count } = await supabase.from('fin_client_billing_lines').select('id, fin_prime_sov!inner(co_id)', { count: 'exact', head: true }).eq('fin_prime_sov.co_id', id).gt('cum_pct', 0);
    if (count) fail('Bu değişikliğin SOV satırları hakedişte faturalandı; geri alınamaz.');
    await supabase.from('fin_prime_sov').delete().eq('co_id', id);
  }
  const { error } = await supabase.from('fin_prime_cos').update(patch).eq('id', id);
  if (error) fail(error.message);
  R('/app/maliyet/sozlesmeler', '/app/maliyet', '/app/maliyet/genel');
}

// ───────── Taahhüt değişikliği (CCO) ─────────
export async function createCco(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id');
  if (!po_id || !str(f, 'title')) fail('Sözleşme ve başlık zorunlu.');
  const { data: po } = await supabase.from('po').select('project_id, status').eq('id', po_id!).single();
  if (!po || !['approved', 'closed'].includes(po.status)) fail('Değişiklik yalnız onaylı sözleşme/siparişe açılır.');
  const number = await nextNo(supabase, po!.project_id, 'CCO');
  const { data, error } = await supabase.from('fin_commitment_cos').insert({ project_id: po!.project_id, po_id, number, title: str(f, 'title') }).select('id').single();
  if (error) fail(error.message);
  const ls = rows(f, ['wps_code', 'cost_type', 'description', 'amount']);
  if (ls.length) await supabase.from('fin_commitment_co_lines').insert(ls.map((l) => ({ co_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type || null, description: l.description, amount: l.amount ?? 0 })));
  redirect(`/app/maliyet/sozlesmeler?p=${po!.project_id}&sekme=taahhut&cco=${data!.id}`);
}
export async function setCcoStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: c } = await supabase.from('fin_commitment_cos').select('status, created_by').eq('id', id).single();
  if (!c) fail('Kayıt yok.');
  if (to === 'approved') { if (c!.status !== 'pending') fail('Önce onaya gönderin.'); sod(user.id, c!.created_by, 'taahhüt değişikliğini'); }
  const { error } = await supabase.from('fin_commitment_cos').update({ status: to, ...(to === 'approved' ? { approved_at: now(), approved_by: user.id } : {}) }).eq('id', id);
  if (error) fail(error.message);
  R('/app/maliyet/sozlesmeler', '/app/maliyet', '/app/maliyet/genel');
}

// ───────── İşveren hakedişi (IPA) ─────────
export async function createClientBilling(f: FormData) {
  const { supabase } = await requireActive();
  const contract_id = str(f, 'contract_id')!;
  const { data: k } = await supabase.from('fin_prime_contracts').select('retention_pct, vat_pct, project_id').eq('id', contract_id).single();
  const { data: last } = await supabase.from('fin_client_billings').select('id, period_no, status').eq('contract_id', contract_id).order('period_no', { ascending: false }).limit(1).maybeSingle();
  if (last && ['draft', 'submitted'].includes(last.status)) fail(`${last.period_no} no'lu hakediş henüz onaylanmadı; önce onu sonuçlandırın.`);
  const { data, error } = await supabase.from('fin_client_billings').insert({ contract_id, period_no: (last?.period_no ?? 0) + 1, period_end: str(f, 'period_end') ?? new Date().toISOString().slice(0, 10), retention_pct: k?.retention_pct ?? 5, vat_pct: k?.vat_pct ?? 20 }).select('id').single();
  if (error) fail(error.message);
  const { data: sov } = await supabase.from('fin_prime_sov').select('id').eq('contract_id', contract_id);
  const prev = last ? (await supabase.from('fin_client_billing_lines').select('sov_id, cum_pct').eq('billing_id', last.id)).data ?? [] : [];
  await supabase.from('fin_client_billing_lines').insert((sov ?? []).map((s) => ({ billing_id: data!.id, sov_id: s.id, cum_pct: prev.find((p) => p.sov_id === s.id)?.cum_pct ?? 0 })));
  redirect(`/app/maliyet/isveren-hakedis/${data!.id}`);
}
export async function saveClientBilling(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: b } = await supabase.from('fin_client_billings').select('status, contract_id, period_no').eq('id', id).single();
  if (b?.status !== 'draft') fail('Yalnız taslak hakediş düzenlenir.');
  const { error } = await supabase.from('fin_client_billings').update({ period_end: str(f, 'period_end'), retention_pct: num(f, 'retention_pct') ?? 0, advance_recovery: num(f, 'advance_recovery') ?? 0, other_deductions: num(f, 'other_deductions') ?? 0, vat_pct: num(f, 'vat_pct') ?? 20, notes: str(f, 'notes') }).eq('id', id);
  if (error) fail(error.message);
  const { data: prevB } = await supabase.from('fin_client_billings').select('id').eq('contract_id', b!.contract_id).eq('period_no', b!.period_no - 1).maybeSingle();
  const prev = prevB ? (await supabase.from('fin_client_billing_lines').select('sov_id, cum_pct').eq('billing_id', prevB.id)).data ?? [] : [];
  const { data: lines } = await supabase.from('fin_client_billing_lines').select('id, sov_id, fin_prime_sov(code)').eq('billing_id', id);
  for (const l of (lines ?? []) as any[]) {
    const v = num(f, `p_${l.id}`); if (v === null) continue;
    const p = Number(prev.find((x) => x.sov_id === l.sov_id)?.cum_pct ?? 0);
    if (v < p) fail(`${l.fin_prime_sov?.code}: kümülatif % önceki hakedişin (%${p}) altına inemez.`);
    if (v > 100) fail(`${l.fin_prime_sov?.code}: %100'ü aşamaz.`);
    await supabase.from('fin_client_billing_lines').update({ cum_pct: v }).eq('id', l.id);
  }
  await recalcBilling(supabase, id, f);
  R(`/app/maliyet/isveren-hakedis/${id}`);
}
/** Fiyat farkı (endekslerden ya da elle) ve stopaj tutarını hesaplayıp hakedişe yazar (C-16). */
async function recalcBilling(supabase: any, id: string, f?: FormData) {
  const { data: b } = await supabase.from('fin_client_billings').select('*, fin_prime_contracts(*), fin_client_billing_lines(sov_id, cum_pct)').eq('id', id).single();
  const k = b.fin_prime_contracts;
  const { data: prevB } = await supabase.from('fin_client_billings').select('fin_client_billing_lines(sov_id, cum_pct)').eq('contract_id', b.contract_id).eq('period_no', b.period_no - 1).maybeSingle();
  const { data: sov } = await supabase.from('fin_prime_sov').select('id, amount').eq('contract_id', b.contract_id);
  const amt = new Map((sov ?? []).map((x: any) => [x.id, Number(x.amount)]));
  const pp = new Map(((prevB?.fin_client_billing_lines ?? []) as any[]).map((l) => [l.sov_id, Number(l.cum_pct)]));
  const lines = (b.fin_client_billing_lines ?? []).map((l: any) => ({ amount: amt.get(l.sov_id) ?? 0, cum_pct: Number(l.cum_pct), prev_pct: pp.get(l.sov_id) ?? 0 }));
  const patch: any = {};
  if (k.escalation_enabled) {
    const indices: Record<string, number> = { ...(b.escalation_indices ?? {}) };
    if (f) for (const w of (k.escalation_weights ?? []) as EscW[]) { const v = num(f, `idx_${w.code}`); if (v !== null) indices[w.code] = v; }
    patch.escalation_indices = indices;
    const manual = f ? f.get('escalation_manual') === 'on' : b.escalation_manual;
    patch.escalation_manual = manual;
    const period = billingCalc(lines, { ...b, escalation_amount: 0 }).periodGross;
    patch.escalation_amount = manual ? (f ? num(f, 'escalation_amount') ?? 0 : b.escalation_amount) : Math.round(escalationCalc(period, Number(k.escalation_b), k.escalation_weights ?? [], indices).amount * 100) / 100;
  } else patch.escalation_amount = 0;
  const c = billingCalc(lines, { ...b, escalation_amount: patch.escalation_amount }, billingOpts(k));
  patch.withholding_amount = Math.round(c.withholding * 100) / 100;
  patch.vat_withheld_amount = Math.round(c.vatWithheld * 100) / 100;
  await supabase.from('fin_client_billings').update(patch).eq('id', id);
}
export async function setClientBillingStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: b } = await supabase.from('fin_client_billings').select('*, fin_prime_contracts(payment_days)').eq('id', id).single();
  if (!b) fail('Kayıt yok.');
  const patch: any = { status: to };
  if (to === 'certified') {
    if (b!.status !== 'submitted') fail('Önce işverene sunun.');
    patch.certified_amount = num(f, 'certified_amount'); patch.certified_by = user.id; patch.certified_at = now();
    const days = Number((b as any).fin_prime_contracts?.payment_days ?? 30);
    const d = new Date(b!.period_end); d.setDate(d.getDate() + days); patch.due_date = str(f, 'due_date') ?? d.toISOString().slice(0, 10);
  }
  if (to === 'paid') { patch.paid_date = str(f, 'paid_date') ?? new Date().toISOString().slice(0, 10); patch.paid_amount = num(f, 'paid_amount') ?? b!.certified_amount; }
  if (to === 'draft' && b!.status === 'paid') fail('Tahsil edilmiş hakediş geri alınamaz.');
  const { error } = await supabase.from('fin_client_billings').update(patch).eq('id', id);
  if (error) fail(error.message);
  R(`/app/maliyet/isveren-hakedis/${id}`, '/app/maliyet/isveren-hakedis', '/app/maliyet/genel', '/app/maliyet/nakit');
}

// ───────── Doğrudan maliyet (DC) ─────────
export async function saveDirectCost(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, id = str(f, 'id');
  const row = { project_id, cost_date: str(f, 'cost_date') ?? new Date().toISOString().slice(0, 10), dc_type: str(f, 'dc_type') ?? 'EXPENSE', wps_code: str(f, 'wps_code'), cost_type: str(f, 'cost_type'), vendor_id: str(f, 'vendor_id'), description: str(f, 'description'), amount: num(f, 'amount') ?? 0, currency: str(f, 'currency') ?? 'TRY' };
  if (!row.wps_code || !row.description || !row.amount) fail('WPS, açıklama ve tutar zorunlu.');
  if (row.dc_type === 'PAYROLL' || row.cost_type === 'LAB') fail('İşçilik (bordro) maliyeti muhasebeden aktarılır (C-15); "Muhasebeden aktar" bölümünü kullanın.');
  const { error } = id ? await supabase.from('fin_direct_costs').update(row).eq('id', id).eq('status', 'pending') : await supabase.from('fin_direct_costs').insert({ ...row, number: await nextNo(supabase, project_id, 'DC', 6) });
  if (error) fail(error.message);
  R('/app/maliyet/dogrudan', '/app/maliyet');
}
export async function setDirectCostStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const ids = f.getAll('ids').map(String).filter(Boolean); const one = str(f, 'id'); if (one) ids.push(one);
  const to = str(f, 'to')!;
  if (!ids.length) fail('Kayıt seçin.');
  const { data: dcs } = await supabase.from('fin_direct_costs').select('id, created_by, number, source').in('id', ids);
  if (to === 'approved') for (const d of dcs ?? []) if (d.source !== 'equipment') sod(user.id, d.created_by, `doğrudan maliyeti (${d.number})`);
  const { error } = await supabase.from('fin_direct_costs').update({ status: to, ...(to === 'approved' ? { approved_by: user.id, approved_at: now() } : {}) }).in('id', ids);
  if (error) fail(error.message);
  R('/app/maliyet/dogrudan', '/app/maliyet', '/app/maliyet/genel');
}
/** Equipment'ın kesinleşmiş iç kirasını (eq_charges POSTED) doğrudan maliyet olarak alır; aynı kayıt ikinci kez alınmaz (C-06). */
export async function importEquipmentCharges(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!;
  const { data: ch } = await supabase.from('eq_charges').select('id, period, wps_code, amount, currency, eq_assets(code, name)').eq('project_id', project_id).eq('status', 'POSTED');
  const { data: have } = await supabase.from('fin_direct_costs').select('source_ref').eq('project_id', project_id).eq('source', 'equipment');
  const got = new Set((have ?? []).map((h) => h.source_ref));
  const { data: closed } = await supabase.from('fin_periods').select('period').eq('project_id', project_id).eq('status', 'closed');
  const shut = new Set((closed ?? []).map((c) => c.period));
  let n = 0;
  for (const c of (ch ?? []) as any[]) {
    if (got.has(`eq:${c.id}`) || !Number(c.amount)) continue;
    const date = shut.has(c.period) ? `${thisMonth()}-01` : `${c.period}-28`;
    const { error } = await supabase.from('fin_direct_costs').insert({ project_id, number: await nextNo(supabase, project_id, 'DC', 6), cost_date: date, dc_type: 'EQUIP', wps_code: c.wps_code ?? '(WPS yok)', cost_type: 'EQP', description: `İç kira ${c.period} · ${c.eq_assets?.code ?? ''} ${c.eq_assets?.name ?? ''}`.trim(), amount: c.amount, currency: c.currency, status: 'approved', source: 'equipment', source_ref: `eq:${c.id}`, approved_at: now() });
    if (!error) n++;
  }
  R('/app/maliyet/dogrudan', '/app/maliyet');
  redirect(`/app/maliyet/dogrudan?p=${project_id}&mesaj=${encodeURIComponent(`${n} iç kira kaydı aktarıldı.`)}`);
}

/** Muhasebeden aktarım (C-15): yapıştırılan satırlar → onaylı doğrudan maliyet. Biçim: tarih;fiş no;WPS;tür;açıklama;tutar;PB
 *  Aynı fiş no ikinci kez alınmaz; kapalı döneme düşen satır atlanır. LAB → bordro, diğerleri yevmiye. */
export async function importAccounting(f: FormData) {
  const { supabase, user } = await requireActive();
  const project_id = str(f, 'project_id')!;
  const text = String(f.get('rows') ?? '').trim();
  if (!text) fail('Aktarılacak satır yok.');
  const batch = `ACC-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`;
  const { data: wps } = await supabase.from('wps_nodes').select('code');
  const known = new Set((wps ?? []).map((w) => w.code));
  let ok = 0; const bad: string[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const [i, line] of lines.entries()) {
    const c = line.split(/\t|;/).map((x) => x.trim());
    if (i === 0 && /tarih|date/i.test(c[0])) continue;
    const [d0, ref, wps_code, ct, desc, amt, cur] = c;
    const date = /^\d{2}\.\d{2}\.\d{4}$/.test(d0 ?? '') ? d0.split('.').reverse().join('-') : d0;
    const a0 = String(amt ?? '').replace(/\s/g, '');
    const amount = Number(a0.includes(',') ? a0.replace(/\./g, '').replace(',', '.') : a0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !ref || !wps_code || !isFinite(amount) || !amount) { bad.push(`${i + 1}: biçim`); continue; }
    if (!known.has(wps_code)) { bad.push(`${i + 1}: WPS ${wps_code} yok`); continue; }
    const type = (ct || 'LAB').toUpperCase();
    const { error } = await supabase.from('fin_direct_costs').insert({ project_id, number: await nextNo(supabase, project_id, 'DC', 6), cost_date: date, dc_type: type === 'LAB' ? 'PAYROLL' : 'JOURNAL', wps_code, cost_type: ['LAB', 'MAT', 'EQP', 'SUB', 'SRV', 'OVH', 'OTH'].includes(type) ? type : 'OTH', description: desc || `Muhasebe fişi ${ref}`, amount, currency: (cur || 'TRY').toUpperCase(), status: 'approved', approved_by: user.id, approved_at: now(), source: 'accounting', source_ref: `acc:${project_id}:${ref}`, import_batch: batch });
    if (error) bad.push(`${i + 1}: ${error.code === '23505' ? `fiş ${ref} zaten alınmış` : error.message.includes('kapalı') ? 'kapalı dönem' : error.message}`); else ok++;
  }
  R('/app/maliyet/dogrudan', '/app/maliyet', '/app/maliyet/genel');
  redirect(`/app/maliyet/dogrudan?p=${project_id}&mesaj=${encodeURIComponent(`${ok} satır aktarıldı (${batch}).${bad.length ? ` Atlanan ${bad.length}: ${bad.slice(0, 6).join(' · ')}` : ''}`)}`);
}

// ───────── Tahmin ─────────
export async function saveForecastRow(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, wps_code = str(f, 'wps_code')!;
  const method = str(f, 'method') ?? 'auto';
  if (['manual_etc', 'manual_eac'].includes(method) && num(f, 'manual_value') === null) fail('Elle yöntemde tutar girin.');
  if (['manual_etc', 'manual_eac', 'performance'].includes(method) && !str(f, 'note')) fail('Elle / performans yönteminde gerekçe yazın (C-07).');
  if (method === 'performance' && !(Number(num(f, 'pct_complete')) > 0)) fail('Performans yönteminde fiziki tamamlanma % girin.');
  const sm = str(f, 'start_month'), em = str(f, 'end_month');
  if (sm && em && em < sm) fail('Bitiş ayı başlangıçtan önce olamaz.');
  const spread: Record<string, number> = {};
  for (const [k, v] of Array.from(f.entries())) if (k.startsWith('m_') && String(v).trim()) spread[k.slice(2)] = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  const { error } = await supabase.from('fin_forecast').upsert({ project_id, wps_code, method, pct_complete: num(f, 'pct_complete'), manual_value: num(f, 'manual_value'), curve: str(f, 'curve') ?? 'linear', start_month: sm, end_month: em, spread, note: str(f, 'note'), updated_at: now() });
  if (error) fail(error.message);
  R('/app/maliyet/tahmin', '/app/maliyet', '/app/maliyet/genel');
}
export async function saveForecastSnapshot(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, period = str(f, 'period') ?? thisMonth();
  const { data: per } = await supabase.from('fin_periods').select('status').eq('project_id', project_id).eq('period', period).maybeSingle();
  if (per?.status === 'closed') fail(`Dönem ${period} kapalı; anlık görüntü değiştirilemez.`);
  const d = await loadCost(supabase, project_id);
  const rows = rollup(d); const T = totals(rows); const rev = await loadRevenue(supabase, project_id);
  const data = Object.keys(d.leaf).map((k) => { const r = rows.find((x) => x.code === k); return r ? { code: k, rb: r.rb, pb: r.pb, pc: r.pc, act: r.act, ftc: r.ftc, eac: r.eac } : null; }).filter(Boolean);
  const { error } = await supabase.from('fin_forecast_snapshots').upsert({ project_id, period, revised_budget: T.rb, projected_budget: T.pb, committed: T.com, actual: T.act, eac: T.eac, revenue: rev.revised, data, note: str(f, 'note') }, { onConflict: 'project_id,period' });
  if (error) fail(error.message);
  R('/app/maliyet/tahmin', '/app/maliyet/genel');
}

// ───────── CVR ve dönem kapanışı ─────────
export async function addCvrAdjustment(f: FormData) {
  const { supabase } = await requireActive();
  const kind = str(f, 'kind')!;
  if (!ADJ_TR[kind]) fail('Düzeltme türü geçersiz.');
  const row = { project_id: str(f, 'project_id'), period: str(f, 'period'), kind, wps_code: str(f, 'wps_code'), amount: num(f, 'amount') ?? 0, reason: str(f, 'reason') };
  if (!row.amount || !row.reason) fail('Tutar ve gerekçe zorunlu.');
  const { error } = await supabase.from('fin_cvr_adjustments').insert(row);
  if (error) fail(error.message.includes('kapalı') ? error.message : error.message);
  R('/app/maliyet/cvr');
}
export async function deleteCvrAdjustment(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('fin_cvr_adjustments').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  R('/app/maliyet/cvr');
}
/** CVR'yi hesaplar, dondurur ve dönemi kapatır (C-12). Hazırlayan (ilk "hazırla" diyen) kapatamaz. */
export async function cvrAction(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const project_id = str(f, 'project_id')!, period = str(f, 'period')!, act = str(f, 'act')!;
  const { data: per } = await supabase.from('fin_periods').select('*').eq('project_id', project_id).eq('period', period).maybeSingle();
  if (act === 'reopen') {
    if (profile.role !== 'admin') fail('Kapalı dönemi yalnız admin açar.');
    await supabase.from('fin_periods').update({ status: 'open', closed_at: null, closed_by: null }).eq('project_id', project_id).eq('period', period);
    R('/app/maliyet/cvr'); return;
  }
  if (per?.status === 'closed') fail('Dönem zaten kapalı.');
  if (act === 'prepare') {
    const { error } = await supabase.from('fin_periods').upsert({ project_id, period, status: 'open', prepared_by: user.id, note: str(f, 'note') });
    if (error) fail(error.message);
    R('/app/maliyet/cvr'); return;
  }
  // close
  if (!per?.prepared_by) fail('Önce CVR\'yi "Hazırlandı" olarak işaretleyin.');
  sod(user.id, per!.prepared_by, 'CVR\'yi');
  const d = await loadCost(supabase, project_id); const rows = rollup(d); const T = totals(rows); const rev = await loadRevenue(supabase, project_id); const w = wip(T, rev);
  const { data: adj } = await supabase.from('fin_cvr_adjustments').select('kind, amount').eq('project_id', project_id).eq('period', period);
  let costAdj = 0, valueAdj = 0;
  for (const a of adj ?? []) { const [, sign, side] = ADJ_TR[a.kind]; if (side === 'cost') costAdj += sign * Number(a.amount); else valueAdj += sign * Number(a.amount); }
  const cvr = { at: now(), cur: 'TRY', cost: T.act, costAdj, adjCost: T.act + costAdj, value: rev.billed, valueAdj, adjValue: rev.billed + valueAdj, margin: rev.billed + valueAdj - (T.act + costAdj), revised_budget: T.rb, eac: T.eac, revenue: rev.revised, forecastMargin: w.margin, earned: w.earned, overUnder: w.overUnder, pct: w.pct };
  const { error } = await supabase.from('fin_periods').update({ status: 'closed', cvr, closed_by: user.id, closed_at: now() }).eq('project_id', project_id).eq('period', period);
  if (error) fail(error.message);
  // dönem kapanırken tahmin anlık görüntüsü de alınır
  const data = rows.filter((r) => d.leaf[r.code]).map((r) => ({ code: r.code, rb: r.rb, pb: r.pb, pc: r.pc, act: r.act, ftc: r.ftc, eac: r.eac }));
  await supabase.from('fin_forecast_snapshots').upsert({ project_id, period, revised_budget: T.rb, projected_budget: T.pb, committed: T.com, actual: T.act, eac: T.eac, revenue: rev.revised, data, note: 'Dönem kapanışı' }, { onConflict: 'project_id,period' });
  R('/app/maliyet/cvr', '/app/maliyet/genel', '/app/maliyet/tahmin');
}
