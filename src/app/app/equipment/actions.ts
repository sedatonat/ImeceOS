'use server';
import { sys, tx } from '@/lib/tx';
import { orgPath } from '@/lib/storage-path';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { periodOf, today } from '@/lib/equipment';
import { moneyIn } from '@/lib/form';
import { readNumber } from '@/lib/form-number';

const S = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? '').trim(); return v || null; };
const N = (fd: FormData, k: string) => readNumber(String(fd.get(k) ?? ''));
const B = (fd: FormData, k: string) => fd.get(k) === 'on' || fd.get(k) === '1';
const back = (to: string, q: Record<string, string>) => redirect(`${to}${to.includes('?') ? '&' : '?'}${new URLSearchParams(q)}`);
/** Turns an RLS rejection or lock trigger message into the user's language. */
const why = (m: string) => (/row-level security/i.test(m) ? tx('This action is limited to the Plant & Equipment department (EQP team membership required).') : m.replace(/^.*?: /, ''));

// ───────── Equipment ─────────
export async function createAsset(fd: FormData) {
  const { supabase } = await requireActive();
  const cls = S(fd, 'class_code');
  if (!cls || !S(fd, 'name')) back('/app/equipment/assets/new', { err: tx('Class and description are required') });
  let code = S(fd, 'code');
  if (!code) {
    const { count } = await supabase.from('eq_assets').select('id', { count: 'exact', head: true }).eq('class_code', cls!);
    code = `EQ-${cls}-${String((count ?? 0) + 1).padStart(4, '0')}`;
  }
  const { error } = await supabase.from('eq_assets').insert({
    code, name: S(fd, 'name'), class_code: cls, ownership: S(fd, 'ownership') ?? 'OWN', make: S(fd, 'make'), model: S(fd, 'model'), year: N(fd, 'year'),
    serial_no: S(fd, 'serial_no'), plate: S(fd, 'plate'), capacity: S(fd, 'capacity'), vendor_id: S(fd, 'vendor_id'), yard: S(fd, 'yard'),
    hour_meter: N(fd, 'hour_meter'), odometer: N(fd, 'odometer'), purchase_date: S(fd, 'purchase_date'), purchase_cost: moneyIn(fd, 'purchase_cost'),
    telematics_id: S(fd, 'telematics_id'), tracker_code: S(fd, 'tracker_code'), note: S(fd, 'note'), currency: S(fd, 'currency'),
  });
  if (error) back('/app/equipment/assets/new', { err: why(error.message) });
  revalidatePath('/app/equipment');
  redirect(`/app/equipment/assets/${code}?ok=${encodeURIComponent(tx('Equipment created. Upload the required documents; it cannot be dispatched while any are missing.'))}`);
}

export async function updateAsset(code: string, fd: FormData) {
  const { supabase } = await requireActive();
  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  for (const k of ['name', 'make', 'model', 'serial_no', 'plate', 'capacity', 'yard', 'location', 'telematics_id', 'tracker_code', 'note', 'currency']) if (fd.has(k)) patch[k] = S(fd, k);
  for (const k of ['year', 'purchase_cost', 'book_value', 'rate_hour', 'rate_standby_hour', 'rate_day', 'rate_month', 'hour_meter', 'odometer']) if (fd.has(k)) patch[k] = N(fd, k);
  if (fd.has('status')) patch.status = S(fd, 'status');
  const { error } = await supabase.from('eq_assets').update(patch).eq('code', code);
  const to = `/app/equipment/assets/${code}?tab=${S(fd, 'tab') ?? 'info'}`;
  if (error) back(to, { err: why(error.message) });
  revalidatePath(`/app/equipment/assets/${code}`);
  back(to, { ok: tx('Saved') });
}

// ───────── Documents ─────────
export async function addDocument(fd: FormData) {
  const { supabase } = await requireActive();
  const asset = S(fd, 'asset_id'), operator = S(fd, 'operator_id'), to = S(fd, 'back') ?? '/app/equipment/documents';
  const { data: doc, error } = await supabase.from('eq_documents').insert({
    asset_id: asset, operator_id: operator, doc_type: S(fd, 'doc_type'), number: S(fd, 'number'), issuer: S(fd, 'issuer'),
    issued_on: S(fd, 'issued_on'), expires_on: S(fd, 'expires_on'), dcc_document_id: S(fd, 'dcc_document_id'), note: S(fd, 'note'),
  }).select('id').single();
  if (error || !doc) back(to, { err: why(error?.message ?? tx('Could not save')) });
  const f = fd.get('file');
  if (f && typeof f === 'object' && 'size' in f && (f as File).size > 0) {
    const file = f as File, path = await orgPath(supabase, `equipment/${asset ?? operator}/${doc!.id}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
    const up = await supabase.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: true });
    if (!up.error) {
      await supabase.from('attachments').insert({ doc_type: 'eq_document', doc_id: doc!.id, category: 'certificate', file_name: file.name, storage_path: path, size_bytes: file.size });
      await supabase.from('eq_documents').update({ file_path: path }).eq('id', doc!.id);
    }
  }
  revalidatePath('/app/equipment');
  back(to, { ok: tx('Document saved') });
}

// ───────── Project request → decision → assignment ─────────
export async function createRequest(fd: FormData) {
  const { supabase, profile } = await requireActive();
  const { error } = await supabase.from('eq_requests').insert({
    project_id: S(fd, 'project_id'), class_code: S(fd, 'class_code'), qty: Math.max(1, N(fd, 'qty') ?? 1), description: S(fd, 'description'),
    wps_code: S(fd, 'wps_code'), cost_code: S(fd, 'cost_code'), need_from: S(fd, 'need_from') ?? today(), need_to: S(fd, 'need_to'),
    operator_required: B(fd, 'operator_required'), priority: S(fd, 'priority') ?? 'NORMAL',
    requested_name: [profile.first_name, profile.last_name].filter(Boolean).join(' ') || profile.email,
  });
  if (error) back('/app/equipment/requests', { err: why(error.message) });
  revalidatePath('/app/equipment/requests');
  back('/app/equipment/requests', { ok: tx('Requisition sent to the Plant & Equipment department') });
}

export async function decideRequest(id: string, fd: FormData) {
  const { supabase } = await requireActive();
  const decision = S(fd, 'decision'); // OWN | RENT | REJECT
  const note = S(fd, 'note');
  if (decision === 'REJECT') {
    const { error } = await supabase.from('eq_requests').update({ status: 'REJECTED', decision_note: note }).eq('id', id);
    if (error) back('/app/equipment/requests', { err: why(error.message) });
  } else if (decision === 'RENT') {
    // External rental: an MR is opened in Procurement (P-01). If an MR code was entered it is linked, otherwise redirect to the new requisition screen.
    const { error } = await supabase.from('eq_requests').update({ status: 'APPROVED', source: 'RENT', mr_code: S(fd, 'mr_code'), decision_note: note ?? tx('External rental · MR to be opened') }).eq('id', id);
    if (error) back('/app/equipment/requests', { err: why(error.message) });
    if (!S(fd, 'mr_code')) redirect('/app/requisitions/new');
  } else {
    const asset = S(fd, 'asset_id');
    if (!asset) back('/app/equipment/requests', { err: tx('Select the equipment to assign') });
    const { data: rq } = await supabase.from('eq_requests').select('*').eq('id', id).single();
    const { data: a } = await supabase.from('eq_assets').select('*, eq_classes(*)').eq('id', asset!).single();
    if (!rq || !a) back('/app/equipment/requests', { err: tx('Record was not found') });
    const c = (a as any).eq_classes ?? {};
    const { data: rent } = a!.rental_id ? await supabase.from('eq_rentals').select('*').eq('id', a!.rental_id).single() : { data: null as any };
    const mk = (v: any) => (v === null || v === undefined ? null : Math.round(Number(v) * (1 + Number(rent?.markup_pct ?? 0) / 100) * 100) / 100);
    const basis = rent ? (rent.rate_basis === 'MONTH' ? 'MONTH' : rent.rate_basis === 'DAY' ? 'DAY' : 'HOUR') : c.charge_basis ?? 'HOUR';
    const { error } = await supabase.from('eq_assignments').insert({
      request_id: id, asset_id: asset, project_id: rq!.project_id, wps_code: rq!.wps_code, cost_code: rq!.cost_code, start_date: rq!.need_from, end_date: rq!.need_to,
      status: 'PLANNED', charge_basis: basis,
      rate_hour: a!.rate_hour ?? c.rate_hour, rate_standby_hour: a!.rate_standby_hour ?? c.rate_standby_hour,
      rate_day: rent?.rate_basis === 'DAY' ? mk(rent.rate) : a!.rate_day ?? c.rate_day, rate_month: rent?.rate_basis === 'MONTH' ? mk(rent.rate) : a!.rate_month ?? c.rate_month,
      currency: rent?.currency ?? a!.currency ?? c.currency ?? 'EUR', note,
    });
    if (error) back('/app/equipment/requests', { err: why(error.message) });
    const { count } = await supabase.from('eq_assignments').select('id', { count: 'exact', head: true }).eq('request_id', id).neq('status', 'CANCELLED');
    await supabase.from('eq_requests').update({ status: (count ?? 0) >= rq!.qty ? 'FULFILLED' : 'PARTIAL', source: 'OWN', decision_note: note }).eq('id', id);
  }
  revalidatePath('/app/equipment/requests');
  back('/app/equipment/requests', { ok: tx('Decision saved') });
}

export async function cancelRequest(id: string) {
  const { supabase } = await requireActive();
  await supabase.from('eq_requests').update({ status: 'CANCELLED' }).eq('id', id);
  revalidatePath('/app/equipment/requests');
}

/** Assignment status: locked equipment cannot move to MOBILIZING / ON_SITE (database trigger). */
export async function moveAssignment(id: string, status: string, backTo: string) {
  const { supabase } = await requireActive();
  const patch: Record<string, any> = { status };
  if (status === 'ON_SITE') patch.actual_start = today();
  if (status === 'RETURNED') patch.actual_end = today();
  const { error } = await supabase.from('eq_assignments').update(patch).eq('id', id);
  if (error) back(backTo, { err: why(error.message) });
  revalidatePath('/app/equipment');
  back(backTo, { ok: tx('Assignment updated') });
}

// ───────── Daily usage ─────────
export async function addUsage(fd: FormData) {
  const { supabase } = await requireActive();
  const to = S(fd, 'back') ?? '/app/equipment/usage';
  const row = {
    asset_id: S(fd, 'asset_id'), work_date: S(fd, 'work_date') ?? today(), work_hours: N(fd, 'work_hours') ?? 0, standby_hours: N(fd, 'standby_hours') ?? 0,
    breakdown_hours: N(fd, 'breakdown_hours') ?? 0, meter_end: N(fd, 'meter_end'), odometer_end: N(fd, 'odometer_end'), fuel_lt: N(fd, 'fuel_lt') ?? 0,
    operator_id: S(fd, 'operator_id'), operator_name: S(fd, 'operator_name'), wps_code: S(fd, 'wps_code'), cost_code: S(fd, 'cost_code'), note: S(fd, 'note'),
    source: S(fd, 'source') ?? 'MANUAL',
  };
  if (!row.asset_id) back(to, { err: tx('Select equipment') });
  if (row.work_hours + row.standby_hours + row.breakdown_hours > 24) back(to, { err: tx('You cannot enter more than 24 hours in total for one day') });
  // Operator certificate check (warning): expired, or not authorised for the class
  let warn = '';
  if (row.operator_id) {
    const [{ data: o }, { data: a }] = await Promise.all([supabase.from('eq_operators').select('name, cert_expires, classes').eq('id', row.operator_id).single(), supabase.from('eq_assets').select('class_code').eq('id', row.asset_id!).single()]);
    if (o?.cert_expires && o.cert_expires < row.work_date) warn = tx('{name}: operator certificate expired on {date}.', { name: o.name, date: o.cert_expires });
    else if (o && a && !(o.classes ?? []).includes(a.class_code)) warn = tx('{name} is not registered for this class ({cls}).', { name: o.name, cls: a.class_code });
  }
  const { error } = await supabase.from('eq_usage').insert(row);
  if (error) back(to, { err: /duplicate|unique/i.test(error.message) ? tx('A record with that day and cost code already exists for this equipment') : why(error.message) });
  if (row.breakdown_hours > 0 && B(fd, 'report_breakdown')) {
    await supabase.from('eq_work_orders').insert({ asset_id: row.asset_id, kind: 'BREAKDOWN', title: row.note ?? tx('Breakdown reported from usage log'), status: 'REQUESTED', priority: 'HIGH', requested_by: row.operator_name });
  }
  revalidatePath('/app/equipment');
  back(to, warn ? { ok: tx('Usage saved'), warn } : { ok: tx('Usage saved') });
}

// ───────── Internal charges ─────────
export async function runCharges(fd: FormData) {
  const { supabase } = await requireActive();
  const p = S(fd, 'period') ?? periodOf(today());
  const { data, error } = await supabase.rpc('eq_charge_run', { p_period: p });
  if (error) back(`/app/equipment/charges?p=${p}`, { err: why(error.message) });
  revalidatePath('/app/equipment/charges');
  back(`/app/equipment/charges?p=${p}`, { ok: tx('{n} draft lines calculated', { n: data ?? 0 }) });
}
export async function postCharges(fd: FormData) {
  const { supabase } = await requireActive();
  const p = S(fd, 'period')!;
  const { data, error } = await supabase.rpc('eq_charge_post', { p_period: p });
  if (error) back(`/app/equipment/charges?p=${p}`, { err: why(error.message) });
  revalidatePath('/app/equipment/charges');
  back(`/app/equipment/charges?p=${p}`, { ok: tx('{n} lines finalised; posted to project cost', { n: data ?? 0 }) });
}

// ───────── Maintenance ─────────
export async function createWorkOrder(fd: FormData) {
  const { supabase, profile } = await requireActive();
  const to = S(fd, 'back') ?? '/app/equipment/maintenance';
  const field = B(fd, 'field'); // breakdown report from site: REQUESTED
  const { data: a } = await supabase.from('eq_assets').select('project_id, hour_meter').eq('id', S(fd, 'asset_id')!).maybeSingle();
  const { data, error } = await supabase.from('eq_work_orders').insert({
    asset_id: S(fd, 'asset_id'), project_id: a?.project_id ?? null, kind: S(fd, 'kind') ?? 'CM', pm_plan_id: S(fd, 'pm_plan_id'), title: S(fd, 'title') ?? tx('Work order'),
    description: S(fd, 'description'), priority: S(fd, 'priority') ?? 'MED', status: field ? 'REQUESTED' : 'OPEN', mechanic: S(fd, 'mechanic'),
    requested_by: S(fd, 'requested_by') ?? ([profile.first_name, profile.last_name].filter(Boolean).join(' ') || profile.email), meter_at: N(fd, 'meter_at') ?? a?.hour_meter ?? null,
  }).select('number').single();
  if (error) back(to, { err: why(error.message) });
  revalidatePath('/app/equipment');
  back(to, { ok: tx('{code} opened', { code: data?.number }) });
}

export async function updateWorkOrder(number: string, fd: FormData) {
  const { supabase } = await requireActive();
  const st = S(fd, 'status');
  const patch: Record<string, any> = {};
  for (const k of ['mechanic', 'note', 'po_code', 'priority']) if (fd.has(k)) patch[k] = S(fd, k);
  for (const k of ['labor_hours', 'labor_cost', 'parts_cost', 'external_cost', 'meter_at']) if (fd.has(k)) patch[k] = N(fd, k) ?? 0;
  if (fd.has('warranty')) patch.warranty = B(fd, 'warranty');
  if (st) {
    patch.status = st;
    if (st === 'IN_PROGRESS') patch.started_at = new Date().toISOString();
    if (st === 'DONE') patch.done_at = new Date().toISOString();
    if (st === 'OPEN' && fd.get('approve') === '1') patch.opened_at = new Date().toISOString();
  }
  const { error } = await supabase.from('eq_work_orders').update(patch).eq('number', number);
  const to = `/app/equipment/maintenance/${number}`;
  if (error) back(to, { err: why(error.message) });
  revalidatePath('/app/equipment');
  back(to, { ok: tx('Work order updated') });
}

// ───────── Inspections ─────────
export async function addInspection(fd: FormData) {
  const { supabase } = await requireActive();
  const asset = S(fd, 'asset_id')!;
  const to = S(fd, 'back') ?? '/app/equipment/inspections';
  const labels = fd.getAll('item').map(String);
  const items = labels.map((it, i) => ({ item: it, ok: fd.get(`ok_${i}`) === 'on', note: String(fd.get(`note_${i}`) ?? '') }));
  const kind = S(fd, 'kind') ?? 'DAILY';
  const result = S(fd, 'result') ?? (items.some((x) => !x.ok) ? (items.filter((x) => !x.ok).length > 1 ? 'FAIL' : 'PASS_NOTES') : 'PASS');
  const { data: a } = await supabase.from('eq_assets').select('project_id, hour_meter').eq('id', asset).single();
  const { data: ins, error } = await supabase.from('eq_inspections').insert({
    asset_id: asset, project_id: a?.project_id ?? null, kind, insp_date: S(fd, 'insp_date') ?? today(), inspector: S(fd, 'inspector'), company: S(fd, 'company'),
    result, items, meter: N(fd, 'meter') ?? a?.hour_meter ?? null, report_no: S(fd, 'report_no'), next_due: S(fd, 'next_due'), note: S(fd, 'note'),
  }).select('id, number').single();
  if (error || !ins) back(to, { err: why(error?.message ?? tx('Could not save')) });
  // Failed → breakdown report (work order), equipment gets locked (eq_asset_compliance.last_insp_fail)
  if (result === 'FAIL') {
    const bad = items.filter((x) => !x.ok).map((x) => `${x.item}${x.note ? ': ' + x.note : ''}`).join(' · ');
    const { data: wo } = await supabase.from('eq_work_orders').insert({ asset_id: asset, project_id: a?.project_id ?? null, kind: 'INSPECTION', inspection_id: ins!.id, title: tx('{code} FAILED', { code: ins!.number }), description: bad || S(fd, 'note'), priority: 'CRIT', status: 'REQUESTED', requested_by: S(fd, 'inspector') }).select('id').single();
    if (wo) await supabase.from('eq_inspections').update({ work_order_id: wo.id }).eq('id', ins!.id);
  }
  // Periodic check: the report is also a document (releases the lock)
  if (kind === 'PERIODIC' && result !== 'FAIL') {
    await supabase.from('eq_documents').insert({ asset_id: asset, doc_type: 'PERIODIC', number: S(fd, 'report_no'), issuer: S(fd, 'company'), issued_on: S(fd, 'insp_date') ?? today(), expires_on: S(fd, 'next_due') });
  }
  revalidatePath('/app/equipment');
  back(to, result === 'FAIL' ? { warn: tx('{code} FAILED: equipment locked, work order opened. It cannot be used until a passing inspection is entered.', { code: ins!.number }) } : { ok: tx('{code} saved', { code: ins!.number }) });
}

// ───────── Operators ─────────
export async function addOperator(fd: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('eq_operators').insert({
    name: S(fd, 'name'), employer_vendor_id: S(fd, 'employer_vendor_id'), employee_no: S(fd, 'employee_no'), phone: S(fd, 'phone'), cert_type: S(fd, 'cert_type'),
    cert_no: S(fd, 'cert_no'), cert_expires: S(fd, 'cert_expires'), classes: fd.getAll('classes').map(String), note: S(fd, 'note'),
  }).select('id').single();
  if (error) back('/app/equipment/operators', { err: why(error.message) });
  if (S(fd, 'cert_no')) await supabase.from('eq_documents').insert({ operator_id: data!.id, doc_type: 'OPERATOR_CERT', number: S(fd, 'cert_no'), expires_on: S(fd, 'cert_expires') });
  revalidatePath('/app/equipment/operators');
  back('/app/equipment/operators', { ok: tx('Operator added') });
}
export async function toggleOperator(id: string, active: boolean) {
  const { supabase } = await requireActive();
  await supabase.from('eq_operators').update({ is_active: active }).eq('id', id);
  revalidatePath('/app/equipment/operators');
}

// ───────── Small tool custody ─────────
export async function checkoutTool(fd: FormData) {
  const { supabase } = await requireActive();
  const asset = S(fd, 'asset_id');
  const { data: lock } = await supabase.from('eq_asset_compliance').select('locked, expired, missing').eq('asset_id', asset!).maybeSingle();
  if (lock?.locked) back('/app/equipment/tools', { err: tx('This tool is locked (calibration / document expired). It cannot be issued.') });
  const { error } = await supabase.from('eq_tool_checkouts').insert({ asset_id: asset, to_kind: S(fd, 'to_kind') ?? 'PERSON', to_name: S(fd, 'to_name'), project_id: S(fd, 'project_id'), due_back: S(fd, 'due_back'), out_condition: S(fd, 'out_condition') ?? tx('Good'), note: S(fd, 'note') });
  if (error) back('/app/equipment/tools', { err: /eq_tool_one_out|duplicate/i.test(error.message) ? tx('This tool is already issued; take it back first.') : why(error.message) });
  await supabase.from('eq_assets').update({ status: 'ASSIGNED', project_id: S(fd, 'project_id') }).eq('id', asset!);
  revalidatePath('/app/equipment/tools');
  back('/app/equipment/tools', { ok: tx('Tool issued') });
}
export async function returnTool(id: string, fd: FormData) {
  const { supabase } = await requireActive();
  const st = S(fd, 'status') ?? 'RETURNED';
  const { data: t } = await supabase.from('eq_tool_checkouts').update({ status: st, back_at: new Date().toISOString(), back_condition: S(fd, 'back_condition') }).eq('id', id).select('asset_id').single();
  if (t) await supabase.from('eq_assets').update({ status: st === 'LOST' ? 'DISPOSED' : st === 'DAMAGED' ? 'SERVICE' : 'AVAILABLE', project_id: null }).eq('id', t.asset_id);
  if (t && st === 'DAMAGED') await supabase.from('eq_work_orders').insert({ asset_id: t.asset_id, kind: 'CM', title: tx('Damaged on return'), description: S(fd, 'back_condition'), status: 'REQUESTED', priority: 'MED' });
  revalidatePath('/app/equipment/tools');
  back('/app/equipment/tools', { ok: tx('Return saved') });
}

// ───────── External rental ─────────
export async function addRental(fd: FormData) {
  const { supabase } = await requireActive();
  const { data: r, error } = await supabase.from('eq_rentals').insert({
    vendor_id: S(fd, 'vendor_id'), project_id: S(fd, 'project_id'), class_code: S(fd, 'class_code'), description: S(fd, 'description') ?? tx('Rented equipment'), wet: B(fd, 'wet'),
    mr_code: S(fd, 'mr_code'), po_code: S(fd, 'po_code'), rate_basis: S(fd, 'rate_basis') ?? 'MONTH', rate: moneyIn(fd, 'rate') ?? 0, currency: S(fd, 'currency') ?? 'EUR',
    min_days: N(fd, 'min_days') ?? 0, markup_pct: N(fd, 'markup_pct') ?? 0, on_hire: S(fd, 'on_hire'), planned_off_hire: S(fd, 'planned_off_hire'), status: S(fd, 'on_hire') ? 'ON_HIRE' : 'PLANNED', note: S(fd, 'note'),
  }).select('id, number, class_code, description, vendor_id, wet').single();
  if (error || !r) back('/app/equipment/rentals', { err: why(error?.message ?? tx('Could not save')) });
  // A card for the rented equipment is opened too (shows in the fleet, the document lock applies to it)
  if (B(fd, 'make_asset') && r!.class_code) {
    const { count } = await supabase.from('eq_assets').select('id', { count: 'exact', head: true }).eq('class_code', r!.class_code);
    const code = `EQ-${r!.class_code}-${String((count ?? 0) + 1).padStart(4, '0')}`;
    const { data: a } = await supabase.from('eq_assets').insert({ code, name: r!.description, class_code: r!.class_code, ownership: r!.wet ? 'RENT_WET' : 'RENT', vendor_id: r!.vendor_id, rental_id: r!.id, serial_no: S(fd, 'serial_no'), plate: S(fd, 'plate') }).select('id').single();
    if (a) await supabase.from('eq_rentals').update({ asset_id: a.id }).eq('id', r!.id);
  }
  revalidatePath('/app/equipment/rentals');
  back('/app/equipment/rentals', { ok: tx('{code} saved', { code: r!.number }) });
}
export async function offHire(id: string, fd: FormData) {
  const { supabase } = await requireActive();
  const st = S(fd, 'status') ?? 'OFF_HIRED';
  const patch: Record<string, any> = { status: st };
  if (st === 'OFF_HIRED') patch.off_hire = S(fd, 'off_hire') ?? today();
  const { error } = await supabase.from('eq_rentals').update(patch).eq('id', id);
  if (error) back('/app/equipment/rentals', { err: why(error.message) });
  revalidatePath('/app/equipment/rentals');
  back('/app/equipment/rentals', { ok: st === 'OFF_HIRED' ? tx('Returned; rental stopped') : tx('Off-hire request to vendor saved') });
}

// ───────── Settings ─────────
export async function saveClass(code: string, fd: FormData) {
  const { supabase } = await requireActive();
  // The form shows built-in texts in the user's language; an unedited text keeps its stored original.
  const { data: old } = await supabase.from('eq_classes').select('name, checklist').eq('code', code).maybeSingle();
  const stored = new Map<string, string>([old?.name, ...(old?.checklist ?? [])].filter(Boolean).map((x: string) => [sys(x), x]));
  const keep = (x: string) => stored.get(x) ?? x;
  const name = S(fd, 'name');
  const { error } = await supabase.from('eq_classes').update({
    name: name && keep(name), charge_basis: S(fd, 'charge_basis'), rate_hour: moneyIn(fd, 'rate_hour'), rate_standby_hour: moneyIn(fd, 'rate_standby_hour'), rate_day: moneyIn(fd, 'rate_day'),
    rate_month: moneyIn(fd, 'rate_month'), shift_hours: N(fd, 'shift_hours') ?? 10, pm_hours: N(fd, 'pm_hours'), pm_days: N(fd, 'pm_days'), periodic_months: N(fd, 'periodic_months'),
    required_docs: fd.getAll('required_docs').map(String), operator_cert: S(fd, 'operator_cert'), checklist: String(fd.get('checklist') ?? '').split('\n').map((x) => x.trim()).filter(Boolean).map(keep),
  }).eq('code', code);
  if (error) back(`/app/equipment/settings?c=${code}`, { err: why(error.message) });
  revalidatePath('/app/equipment');
  back(`/app/equipment/settings?c=${code}`, { ok: tx('{code} saved. New rates apply only to new assignments.', { code }) });
}
export async function saveSettings(fd: FormData) {
  const { supabase } = await requireActive();
  const rows = [
    { key: 'fuel_price', value: { amount: N(fd, 'fuel_amount') ?? 0, currency: S(fd, 'fuel_currency') ?? 'EUR' } },
    { key: 'expiry_warn_days', value: N(fd, 'expiry_warn_days') ?? 30 },
    { key: 'idle_rule', value: { days: N(fd, 'idle_days') ?? 7, avg_hours: N(fd, 'idle_avg') ?? 2 } },
  ];
  const { error } = await supabase.from('eq_settings').upsert(rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), { onConflict: 'org_id,key' });
  if (error) back('/app/equipment/settings', { err: why(error.message) });
  revalidatePath('/app/equipment');
  back('/app/equipment/settings', { ok: tx('Settings saved') });
}

/** Bulk daily usage (like an HCSS HeavyJob timesheet): all of a project's equipment on site in one form. */
export async function addUsageBulk(fd: FormData) {
  const { supabase } = await requireActive();
  const date = S(fd, 'work_date') ?? today(), to = `/app/equipment/usage?p=${S(fd, 'project_id') ?? ''}&d=${date}`;
  const ids = fd.getAll('asset').map(String);
  const rows = ids.map((id) => ({
    asset_id: id, work_date: date, work_hours: N(fd, `w_${id}`) ?? 0, standby_hours: N(fd, `s_${id}`) ?? 0, breakdown_hours: N(fd, `b_${id}`) ?? 0,
    fuel_lt: N(fd, `f_${id}`) ?? 0, meter_end: N(fd, `m_${id}`), operator_id: S(fd, `o_${id}`), source: 'MANUAL',
  })).filter((r) => r.work_hours || r.standby_hours || r.breakdown_hours || r.fuel_lt || r.meter_end);
  if (!rows.length) back(to, { err: tx('No filled rows') });
  let ok = 0; const bad: string[] = [];
  for (const r of rows) {
    if (r.work_hours + r.standby_hours + r.breakdown_hours > 24) { bad.push(tx('{id}: over 24 hours', { id: r.asset_id.slice(0, 6) })); continue; }
    const { error } = await supabase.from('eq_usage').insert(r);
    if (error) bad.push(/duplicate|unique/i.test(error.message) ? tx('record for the same day exists') : why(error.message)); else ok++;
  }
  revalidatePath('/app/equipment');
  back(to, bad.length ? { ok: tx('{n} lines saved', { n: ok }), warn: tx('{n} lines skipped: {list}', { n: bad.length, list: Array.from(new Set(bad)).join(' · ') }) } : { ok: tx('{n} lines saved', { n: ok }) });
}
