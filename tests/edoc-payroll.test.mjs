// Database rules of e-documents (UBL-TR, trial provider, send queue) and the payroll tables.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const { buildDespatchXml, buildInvoiceXml, computeTotals, isValidTckn, isValidVkn, validateDespatch, validateInvoice } = await import('../src/lib/edoc/ubl.ts');
const { createMockProvider } = await import('../src/lib/edoc/providers/mock.ts');
const { backoffMs, MAX_ATTEMPTS, nextStatus, processOutbox } = await import('../src/lib/edoc/queue.ts');

/** Generates a VKN with a valid check digit. */
const vkn = (nine) => { for (let d = 0; d < 10; d++) if (isValidVkn(nine + d)) return nine + d; throw new Error('no vkn'); };
const SELLER = vkn('123456789'), BUYER = vkn('987654321'), REJECTER = vkn('555555555');
const TCKN = '10000000146';

const invoice = (over = {}) => ({
  kind: 'efatura', scenario: 'TICARI', typeCode: 'TEVKIFAT', ettn: '6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5', number: 'IME2026000000001',
  issueDate: '2026-12-12', issueTime: '10:30:00', currency: 'TRY',
  supplier: { id: SELLER, name: 'Deneme Yapı A.Ş.', taxOffice: 'Kadıköy', street: 'Örnek Cad. 1', district: 'Kadıköy', city: 'İstanbul' },
  customer: { id: BUYER, name: 'İşveren & Ortakları Ltd.', taxOffice: 'Çankaya', city: 'Ankara' },
  lines: [
    { name: '3. hakediş iş bedeli', qty: 1, unit: 'C62', unitPrice: 100000, vatRate: 20, withholdingCode: '601', withholdingRate: 40 },
    { name: 'Ek iş <beton>', qty: 2, unit: 'MTQ', unitPrice: 5000, vatRate: 10 },
  ],
  ...over,
});

const num = (xml, re) => Number(xml.match(re)?.[1]);
const all = (xml, re) => [...xml.matchAll(re)].map((m) => Number(m[1]));
/** Simple well-formedness check: every opened element is closed. */
function balanced(xml) {
  const stack = [];
  for (const m of xml.replace(/<\?[^>]*\?>/g, '').matchAll(/<(\/?)([A-Za-z][\w:.-]*)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (!m[1]) stack.push(m[2]); else if (stack.pop() !== m[2]) return false;
  }
  return stack.length === 0;
}

// ───────────── UBL-TR ─────────────

test('identity number check digits', () => {
  assert.ok(isValidVkn(SELLER) && isValidVkn(BUYER));
  assert.ok(!isValidVkn(SELLER.slice(0, 9) + ((Number(SELLER[9]) + 1) % 10)));
  assert.ok(isValidTckn(TCKN));
  assert.ok(!isValidTckn('10000000147'));
});

test('totals: groups by VAT rate, 4/10 withholding, payable amount', () => {
  const t = computeTotals(invoice());
  assert.equal(t.lineExtension, 110000);
  assert.equal(t.vat, 21000);
  assert.equal(t.taxInclusive, 131000);
  assert.equal(t.withheld, 8000);
  assert.equal(t.payable, 123000);
  assert.deepEqual(t.taxGroups.map((g) => [g.rate, g.taxable, g.tax]), [[20, 100000, 20000], [10, 10000, 1000]]);
  assert.deepEqual(t.withholdingGroups, [{ code: '601', rate: 40, taxable: 20000, amount: 8000 }]);
});

test('e-invoice XML: mandatory elements, escaping, well-formedness and consistent totals', () => {
  const d = invoice();
  assert.deepEqual(validateInvoice(d), []);
  const x = buildInvoiceXml(d);
  assert.ok(balanced(x), 'XML is balanced');
  for (const re of [/<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"/, /<cbc:UBLVersionID>2\.1</, /<cbc:CustomizationID>TR1\.2</,
    /<cbc:ProfileID>TICARIFATURA</, /<cbc:ID>IME2026000000001</, /<cbc:UUID>6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5</, /<cbc:IssueDate>2026-12-12</,
    /<cbc:InvoiceTypeCode>TEVKIFAT</, /<cbc:DocumentCurrencyCode>TRY</, /<cbc:LineCountNumeric>2</, /<cac:Signature>/,
    new RegExp(`<cac:AccountingSupplierParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="VKN">${SELLER}<`),
    new RegExp(`<cac:AccountingCustomerParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="VKN">${BUYER}<`),
    /<cac:PartyTaxScheme><cac:TaxScheme><cbc:Name>Kadıköy</, /<cbc:TaxTypeCode>0015</, /<cbc:TaxTypeCode>601</]) assert.match(x, re);
  assert.match(x, /İşveren &amp; Ortakları/);
  assert.match(x, /Ek iş &lt;beton&gt;/);
  assert.equal(num(x, /<cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="TRY">([\d.]+)</), 110000);
  assert.equal(num(x, /<cbc:TaxInclusiveAmount currencyID="TRY">([\d.]+)</), 131000);
  assert.equal(num(x, /<cbc:PayableAmount currencyID="TRY">([\d.]+)</), 123000);
  assert.equal(num(x, /<cac:WithholdingTaxTotal><cbc:TaxAmount currencyID="TRY">([\d.]+)</), 8000);
  // Line amounts and line VAT add up to the grand totals.
  const lineExt = all(x, /<cac:InvoiceLine>.*?<cbc:LineExtensionAmount currencyID="TRY">([\d.]+)</g);
  assert.equal(lineExt.length, 2);
  const lines = x.split('<cac:InvoiceLine>').slice(1);
  assert.equal(lines.reduce((a, l) => a + num(l, /<cbc:LineExtensionAmount currencyID="TRY">([\d.]+)</), 0), 110000);
  assert.equal(lines.reduce((a, l) => a + num(l, /<cac:TaxTotal><cbc:TaxAmount currencyID="TRY">([\d.]+)</), 0), num(x, /<\/cac:AccountingCustomerParty><cac:TaxTotal><cbc:TaxAmount currencyID="TRY">([\d.]+)</));
  assert.match(lines[1], /<cbc:InvoicedQuantity unitCode="MTQ">2</);
});

test('e-archive, foreign currency, exemption and invalid data', () => {
  const ea = buildInvoiceXml(invoice({ kind: 'earsiv', scenario: 'TEMEL', typeCode: 'SATIS', customer: { id: TCKN, name: 'Ali Işık', firstName: 'Ali', familyName: 'Işık' }, lines: [{ name: 'Danışmanlık', qty: 1, unit: 'HUR', unitPrice: 1000, vatRate: 20 }] }));
  assert.match(ea, /<cbc:ProfileID>EARSIVFATURA</);
  assert.match(ea, /Gönderim Şekli: ELEKTRONIK/);
  assert.match(ea, new RegExp(`schemeID="TCKN">${TCKN}<.*<cac:Person><cbc:FirstName>Ali</cbc:FirstName><cbc:FamilyName>Işık<`));
  const usd = invoice({ currency: 'USD', fxRate: 42.1234, typeCode: 'SATIS', lines: [{ name: 'Çelik', qty: 3, unit: 'TNE', unitPrice: 850.5, vatRate: 20 }] });
  assert.deepEqual(validateInvoice(usd), []);
  const ux = buildInvoiceXml(usd);
  assert.match(ux, /<cbc:CalculationRate>42\.1234</);
  assert.match(ux, /<cbc:PayableAmount currencyID="USD">3061\.80</);
  const ex = invoice({ typeCode: 'ISTISNA', lines: [{ name: 'İhraç kayıtlı', qty: 1, unit: 'C62', unitPrice: 500, vatRate: 0, exemptionCode: '301', exemptionReason: '11/1-a Mal ihracatı' }] });
  assert.deepEqual(validateInvoice(ex), []);
  assert.match(buildInvoiceXml(ex), /<cbc:TaxExemptionReasonCode>301</);
  const errs = validateInvoice(invoice({ number: 'IME2025000000001', currency: 'EUR', typeCode: 'SATIS', customer: { id: TCKN, name: 'X' }, lines: [{ name: '', qty: 0, unit: 'C62', unitPrice: 1, vatRate: 0 }] }));
  for (const re of [/year/, /exchange rate is required/, /first and family name/, /goods\/service name/, /quantity/, /exemption code/]) assert.ok(errs.some((e) => re.test(e)), `expected ${re}: ${errs}`);
  assert.ok(validateInvoice(invoice({ typeCode: 'SATIS' })).some((e) => /TEVKIFAT/.test(e)));
});

test('e-despatch XML: TEMELIRSALIYE, plate, driver, lines', () => {
  const d = { ettn: '0a1b2c3d-1111-4222-8333-944455566677', number: 'IMI2026000000001', issueDate: '2026-12-12', shipDate: '2026-12-12', shipTime: '08:00:00',
    supplier: { id: SELLER, name: 'Deneme Yapı A.Ş.', taxOffice: 'Kadıköy', city: 'İstanbul' }, customer: { id: BUYER, name: 'Şantiye', city: 'Ankara' },
    plate: '34ABC123', driver: { firstName: 'Veli', familyName: 'Kaya', tckn: TCKN }, lines: [{ name: 'Kalıp', qty: 120, unit: 'MTK' }, { name: 'Demir', qty: 2.5, unit: 'TNE' }] };
  assert.deepEqual(validateDespatch(d), []);
  const x = buildDespatchXml(d);
  assert.ok(balanced(x));
  for (const re of [/<DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2"/, /<cbc:ProfileID>TEMELIRSALIYE</, /<cbc:DespatchAdviceTypeCode>SEVK</,
    /schemeID="PLAKA">34ABC123</, /<cbc:NationalityID>10000000146</, /<cbc:ActualDespatchDate>2026-12-12</, /<cbc:DeliveredQuantity unitCode="TNE">2\.5</]) assert.match(x, re);
  assert.equal([...x.matchAll(/<cac:DespatchLine>/g)].length, 2);
  assert.ok(validateDespatch({ ...d, plate: undefined }).some((e) => /plate/.test(e)));
});

// ───────────── Trial provider and queue ─────────────

test('trial provider: taxpayer query, idempotent send, status, cancel, inbox', async () => {
  let now = Date.parse('2026-12-12T10:00:00Z');
  const p = createMockProvider({ acceptAfterMs: 60e3, rejectReceivers: [REJECTER], now: () => now });
  assert.equal((await p.queryTaxpayer(BUYER)).isEinvoiceUser, true);
  assert.equal((await p.queryTaxpayer(TCKN)).isEinvoiceUser, false);
  const xml = buildInvoiceXml(invoice());
  const req = { kind: 'efatura', ettn: invoice().ettn, number: invoice().number, xml, receiverId: BUYER, idempotencyKey: 'k1' };
  const a = await p.send(req), b = await p.send(req);
  assert.equal(a.providerRef, b.providerRef, 'the same key does not produce a second document');
  assert.equal((await p.status('efatura', req.ettn, a.providerRef)).status, 'sent');
  now += 61e3;
  assert.equal((await p.status('efatura', req.ettn, a.providerRef)).status, 'accepted');
  await assert.rejects(p.send({ ...req, idempotencyKey: 'k2', receiverId: TCKN }), (e) => e.retryable === false && /e-Archive/.test(e.message));
  await assert.rejects(p.send({ ...req, idempotencyKey: 'k3', ettn: '00000000-0000-4000-8000-000000000000' }), (e) => e.retryable === false);
  assert.equal((await p.cancel('earsiv', req.ettn, 'Hatalı tutar')).status, 'cancelled');
  assert.equal((await p.answer('x', false, 'Eksik teslim')).status, 'rejected');
  const inbox = await p.fetchInbox();
  assert.equal(inbox[0].scenario, 'TICARI');
});

/** In-memory OutboxStore: tests the queue logic without a database. */
function memoryStore(docs) {
  const box = [], events = [];
  return {
    box, events, docs,
    add(item) { box.push({ state: 'pending', attempts: 0, next_at: 0, payload: {}, inbox_id: null, ...item }); },
    async claim(limit, now) { const due = box.filter((b) => b.state === 'pending' && b.next_at <= now.getTime()).slice(0, limit); due.forEach((b) => (b.state = 'working')); return due.map((b) => ({ ...b })); },
    async loadDocument(id) { return docs.get(id) ?? null; },
    async loadInbox() { return null; },
    async markDone(i) { Object.assign(box.find((b) => b.id === i.id), { state: 'done', attempts: i.attempts + 1 }); },
    async markRetry(i, error, at) { Object.assign(box.find((b) => b.id === i.id), { state: 'pending', attempts: i.attempts + 1, last_error: error, next_at: at.getTime() }); },
    async markDead(i, error) { Object.assign(box.find((b) => b.id === i.id), { state: 'dead', attempts: i.attempts + 1, last_error: error }); },
    async patchDocument(id, patch) {
      const d = docs.get(id);
      if (patch.status && patch.status !== d.status) assert.ok(nextStatus(d.status, patch.status === 'sent' ? 'sent' : patch.status) || patch.status === 'sent' || patch.status === 'rejected', `${d.status}→${patch.status}`);
      Object.assign(d, patch);
    },
    async answerInbox() {},
    async log(org, e) { events.push(e); },
  };
}

test('queue: waits and retries on a temporary error, then sends; the status query records acceptance', async () => {
  let now = Date.parse('2026-12-12T10:00:00Z');
  const clock = () => new Date(now);
  const p = createMockProvider({ failSends: 1, now: () => now });
  const d = invoice();
  const docs = new Map([['d1', { id: 'd1', org_id: 'o', kind: 'efatura', status: 'queued', ettn: d.ettn, number: d.number, xml: buildInvoiceXml(d), receiver_vkn: BUYER, provider_ref: null }]]);
  const st = memoryStore(docs);
  st.add({ id: 'q1', org_id: 'o', document_id: 'd1', op: 'send', idempotency_key: 'd1:send' });
  let r = await processOutbox(st, async () => p, { now: clock });
  assert.deepEqual([r.done, r.retried, r.dead], [0, 1, 0]);
  assert.equal(docs.get('d1').status, 'queued');
  assert.equal(st.box[0].next_at, now + backoffMs(1));
  r = await processOutbox(st, async () => p, { now: clock });
  assert.equal(r.done, 0, 'not retried before the wait time is over');
  now += backoffMs(1);
  r = await processOutbox(st, async () => p, { now: clock });
  assert.equal(r.done, 1);
  assert.equal(docs.get('d1').status, 'sent');
  assert.match(docs.get('d1').provider_ref, /^MOCK\|efatura\|TICARI\|/);
  st.add({ id: 'q2', org_id: 'o', document_id: 'd1', op: 'status', idempotency_key: 'd1:status:1' });
  await processOutbox(st, async () => p, { now: clock });
  assert.equal(docs.get('d1').status, 'accepted');
  st.add({ id: 'q3', org_id: 'o', document_id: 'd1', op: 'cancel', idempotency_key: 'd1:cancel', payload: { reason: 'Yanlış alıcı' } });
  await processOutbox(st, async () => p, { now: clock });
  assert.equal(docs.get('d1').status, 'cancelled');
});

test('queue: a permanent error rejects the document; a buyer rejecting a commercial invoice; retry limit', async () => {
  const now = Date.parse('2026-12-12T10:00:00Z');
  const p = createMockProvider({ rejectReceivers: [REJECTER], now: () => now });
  const d = invoice();
  const docs = new Map([
    ['bad', { id: 'bad', org_id: 'o', kind: 'efatura', status: 'queued', ettn: '11111111-1111-4111-8111-111111111111', number: d.number, xml: buildInvoiceXml(d), receiver_vkn: BUYER, provider_ref: null }],
    ['rej', { id: 'rej', org_id: 'o', kind: 'efatura', status: 'queued', ettn: d.ettn, number: d.number, xml: buildInvoiceXml(invoice({ customer: { ...d.customer, id: REJECTER } })), receiver_vkn: REJECTER, provider_ref: null }],
  ]);
  const st = memoryStore(docs);
  st.add({ id: 'a', org_id: 'o', document_id: 'bad', op: 'send', idempotency_key: 'bad:send' });
  st.add({ id: 'b', org_id: 'o', document_id: 'rej', op: 'send', idempotency_key: 'rej:send' });
  const r = await processOutbox(st, async () => p, { now: () => new Date(now) });
  assert.deepEqual([r.done, r.dead], [1, 1]);
  assert.equal(docs.get('bad').status, 'rejected');
  assert.match(docs.get('bad').answer_note, /ETTN/);
  st.add({ id: 'c', org_id: 'o', document_id: 'rej', op: 'status', idempotency_key: 'rej:status' });
  await processOutbox(st, async () => p, { now: () => new Date(now) });
  assert.equal(docs.get('rej').status, 'rejected');
  // Constant temporary error: given up after MAX_ATTEMPTS, the document stays queued (retried by hand).
  const down = { name: 'down', testMode: true, send: async () => { throw Object.assign(new Error('zaman aşımı'), { retryable: true }); } };
  const docs2 = new Map([['x', { ...docs.get('rej'), id: 'x', status: 'queued', provider_ref: null }]]);
  const st2 = memoryStore(docs2);
  st2.add({ id: 'z', org_id: 'o', document_id: 'x', op: 'send', idempotency_key: 'x:send', attempts: MAX_ATTEMPTS - 1 });
  const r2 = await processOutbox(st2, async () => down, { now: () => new Date(now) });
  assert.equal(r2.dead, 1);
  assert.equal(docs2.get('x').status, 'queued');
  assert.equal(nextStatus('accepted', 'sent'), null);
  assert.equal(nextStatus('sent', 'accepted'), 'accepted');
});

// ───────────── Database rules ─────────────

const db = await freshDb({ upTo: '0055' });
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin');
const pay1 = await user('pay1'), pay2 = await user('pay2'), worker = await user('worker');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
for (const u of [pay1, pay2, worker]) await db.query(`insert into org_members(org_id, user_id) values ($1,$2) on conflict do nothing`, [org, u]);
const give = async (uid, code) => as(admin, `insert into member_profiles(org_id,member_id,profile_id)
  select $1, m.id, p.id from org_members m, access_profiles p where m.org_id=$1 and m.user_id=$2 and p.org_id=$1 and p.code=$3 on conflict do nothing`, [org, uid, code]);
await give(pay1, 'payroll_staff');
await give(pay2, 'payroll_staff');
await give(worker, 'standard');

test('permissions: no payroll or e-document in the standard profile; the pay card is only in the Bordro profile', async () => {
  const std = (await db.query(`select permission from profile_permissions pp join access_profiles p on p.id = pp.profile_id where p.org_id=$1 and p.code='standard'`, [org])).rows.map((r) => r.permission);
  assert.ok(std.length > 0);
  assert.ok(!std.some((k) => /^(payroll|edoc)\./.test(k)));
  const has = async (u, k) => (await as(u, `select public.has_perm($1,$2) v`, [org, k])).rows[0].v;
  assert.equal(await has(worker, 'payroll.pay.view'), false);
  assert.equal(await has(admin, 'payroll.pay.view'), false, 'even the organisation admin does not see it without the Bordro profile');
  assert.equal(await has(admin, 'edoc.documents.send'), true);
  assert.equal(await has(pay1, 'payroll.pay.view'), true);
  assert.equal(await has(pay1, 'edoc.documents.view'), false);
  // Profiles are set up in a new organisation too.
  const o2 = (await one(`select public.core_new_org('İkinci', null) id`)).id;
  assert.equal((await one(`select count(*)::int n from access_profiles where org_id=$1 and code='payroll_staff'`, [o2])).n, 1);
});

let emp;
test('pay card: cannot be read or written without permission; format checks', async () => {
  emp = (await one(`insert into hr_employees(org_id,reg_no,first_name,last_name,start_date) values ($1,'7','Ali','Işık','2025-01-01') returning id`, [org])).id;
  await as(pay1, `insert into hr_employee_pay(employee_id, valid_from, wage, tckn, iban, occupation_code) values ($1,'2026-01-01',50000,'10000000146','TR000000000000000000000001','7112.01')`, [emp]);
  assert.equal((await as(pay1, 'select * from hr_employee_pay')).rows.length, 1);
  assert.equal((await as(worker, 'select * from hr_employee_pay')).rows.length, 0);
  assert.equal((await as(admin, 'select * from hr_employee_pay')).rows.length, 0);
  await assert.rejects(as(worker, `insert into hr_employee_pay(employee_id, valid_from, wage) values ($1,'2026-02-01',1)`, [emp]), /row-level security/);
  await assert.rejects(as(pay1, `insert into hr_employee_pay(employee_id, valid_from, wage, iban) values ($1,'2026-03-01',1,'DE89370400440532013000')`, [emp]), /check constraint/);
});

test('payroll parameters: sample rows are visible to all and cannot be changed; an organisation copy needs a responsible person', async () => {
  assert.equal((await as(worker, 'select * from pr_params where org_id is null')).rows.length, 3);
  const base = (await one(`select id from pr_params where org_id is null and valid_from='2026-01-01'`)).id;
  assert.equal((await as(pay1, `update pr_params set min_wage_gross=1 where id=$1`, [base])).affectedRows, 0);
  await assert.rejects(as(worker, `insert into pr_params(org_id, valid_from, min_wage_gross, sgk_floor, sgk_ceiling, tax_brackets, severance_ceiling, responsible)
    values ($1,'2026-01-01',1,1,2,'[{"upto":null,"rate":0.15}]',1,'X')`, [org]), /row-level security/);
  await assert.rejects(as(pay1, `insert into pr_params(org_id, valid_from, min_wage_gross, sgk_floor, sgk_ceiling, tax_brackets, severance_ceiling)
    values ($1,'2026-01-01',33030,33030,247725,'[{"upto":null,"rate":0.15}]',64948.77)`, [org]), /sorumlu/);
  await as(pay1, `insert into pr_params(org_id, valid_from, min_wage_gross, sgk_floor, sgk_ceiling, tax_brackets, severance_ceiling, responsible)
    values ($1,'2026-01-01',33030,33030,247725,'[{"upto":190000,"rate":0.15},{"upto":null,"rate":0.2}]',64948.77,'Bordro sorumlusu')`, [org]);
  assert.equal((await as(pay1, `select * from pr_params where valid_from='2026-01-01'`)).rows.length, 2);
});

test('payroll period: the calculator cannot approve; an approved period and its lines are not changed or deleted', async () => {
  const run = (await as(pay1, `insert into pr_runs(period) values ('2026-11') returning id`)).rows[0].id;
  await assert.rejects(as(pay1, `update pr_runs set status='calculated' where id=$1`, [run]), /personel yok/);
  await as(pay1, `insert into pr_lines(run_id, employee_id, days, gross, total_gross, net_pay, payout) values ($1,$2,30,50000,50000,39258.58,39258.58)`, [run, emp]);
  await as(pay1, `update pr_runs set status='calculated' where id=$1`, [run]);
  assert.equal((await one('select calculated_by from pr_runs where id=$1', [run])).calculated_by, pay1);
  await assert.rejects(as(pay1, `insert into pr_lines(run_id, employee_id) values ($1,$2)`, [run, emp]), /taslak/);
  await assert.rejects(as(pay1, `update pr_runs set status='approved' where id=$1`, [run]), /hesaplayan/);
  await assert.rejects(as(worker, `update pr_runs set status='approved' where id=$1`, [run]).then((r) => { if (!r.affectedRows) throw new Error('row-level security'); }), /row-level security|not allowed/);
  await as(pay2, `update pr_runs set status='approved' where id=$1`, [run]);
  const r = await one('select status, approved_by from pr_runs where id=$1', [run]);
  assert.deepEqual([r.status, r.approved_by], ['approved', pay2]);
  await assert.rejects(as(pay2, `update pr_runs set note='x' where id=$1`, [run]), /Onaylı bordro/);
  await assert.rejects(as(pay2, `update pr_lines set net_pay=1 where run_id=$1`, [run]), /taslak/);
  await assert.rejects(as(pay2, `delete from pr_lines where run_id=$1`, [run]), /taslak/);
  await assert.rejects(as(pay2, `delete from pr_runs where id=$1`, [run]).then((x) => { if (!x.affectedRows) throw new Error('silinmedi'); }), /silinmedi|silinemez/);
  await assert.rejects(db.query(`update pr_runs set status='draft' where id=$1`, [run]), /Onaylı bordro/, 'the service role cannot change it either');
  assert.equal((await as(worker, 'select * from pr_runs')).rows.length, 0);
});

const XML = '<Invoice/>';
let doc;
test('e-document: draft → number → queue; content freezes; status moves only through the queue', async () => {
  await assert.rejects(as(worker, `insert into edoc_documents(kind, receiver_vkn, receiver_name) values ('efatura',$1,'X')`, [BUYER]), /row-level security/);
  doc = (await as(admin, `insert into edoc_documents(kind, scenario, receiver_vkn, receiver_name, issue_date, data) values ('efatura','TICARI',$1,'İşveren','2026-12-12','{}') returning id`, [BUYER])).rows[0].id;
  await assert.rejects(as(admin, `update edoc_documents set status='queued' where id=$1`, [doc]), /kuyruğu/);
  await assert.rejects(as(admin, `select public.edoc_request($1,'send')`, [doc]), /numara ve XML/);
  const n1 = (await as(admin, `select public.edoc_reserve_number($1) n`, [doc])).rows[0].n;
  assert.equal(n1, 'IME2026000000001');
  assert.equal((await as(admin, `select public.edoc_reserve_number($1) n`, [doc])).rows[0].n, n1, 'a second call returns the same number');
  await assert.rejects(as(admin, `update edoc_documents set number='IME2026000000009' where id=$1`, [doc]), /numarası/);
  await assert.rejects(as(admin, `delete from edoc_documents where id=$1`, [doc]).then((r) => { if (!r.affectedRows) throw new Error('silinmedi'); }), /silinmedi|silinemez/);
  await as(admin, `update edoc_documents set xml=$2, payable_amount=123000 where id=$1`, [doc, XML]);
  await assert.rejects(as(worker, `select public.edoc_request($1,'send')`, [doc]), /not allowed/);
  const q1 = (await as(admin, `select public.edoc_request($1,'send') id`, [doc])).rows[0].id;
  const q2 = (await as(admin, `select public.edoc_request($1,'send') id`, [doc])).rows[0].id;
  assert.equal(q1, q2, 'a double click does not open a second queue row');
  assert.equal((await one(`select count(*)::int n from edoc_outbox where document_id=$1`, [doc])).n, 1);
  assert.equal((await one('select status from edoc_documents where id=$1', [doc])).status, 'queued');
  assert.equal((await as(admin, `update edoc_documents set payable_amount=1 where id=$1`, [doc])).affectedRows, 0, 'not a draft: the user cannot write');
  // Queue worker (service role)
  await assert.rejects(db.query(`update edoc_documents set payable_amount=1 where id=$1`, [doc]), /içeriği/);
  await db.query(`update edoc_documents set status='sent', provider='mock', provider_ref='MOCK|x', sent_at=now() where id=$1`, [doc]);
  await assert.rejects(db.query(`update edoc_documents set status='draft' where id=$1`, [doc]), /geçemez/);
  await db.query(`update edoc_documents set status='accepted' where id=$1`, [doc]);
  // The second document takes the next number.
  const d2 = (await as(admin, `insert into edoc_documents(kind, receiver_vkn, receiver_name, issue_date) values ('efatura',$1,'B','2026-12-12') returning id`, [BUYER])).rows[0].id;
  assert.equal((await as(admin, `select public.edoc_reserve_number($1) n`, [d2])).rows[0].n, 'IME2026000000002');
  const d3 = (await as(admin, `insert into edoc_documents(kind, receiver_vkn, receiver_name, issue_date) values ('earsiv',$1,'C','2026-12-12') returning id`, [TCKN])).rows[0].id;
  assert.equal((await as(admin, `select public.edoc_reserve_number($1) n`, [d3])).rows[0].n, 'IMA2026000000001', 'e-archive is a separate series');
});

test('e-document: cancelling needs a reason; queue and event log are closed to users; no second live document from the same source', async () => {
  await assert.rejects(as(admin, `select public.edoc_request($1,'cancel')`, [doc]), /gerekçesi/);
  await as(admin, `select public.edoc_request($1,'cancel','Yanlış tutar')`, [doc]);
  assert.equal((await one(`select payload->>'reason' r from edoc_outbox where document_id=$1 and op='cancel'`, [doc])).r, 'Yanlış tutar');
  await assert.rejects(as(admin, `insert into edoc_outbox(org_id, document_id, op, idempotency_key) values ($1,$2,'send','x')`, [org, doc]), /permission denied/);
  await assert.rejects(as(admin, `insert into edoc_events(org_id, kind) values ($1,'x')`, [org]), /permission denied/);
  await assert.rejects(as(admin, `delete from edoc_events`), /permission denied/);
  assert.ok((await as(admin, `select * from edoc_events where document_id=$1`, [doc])).rows.length >= 3);
  assert.equal((await as(worker, 'select * from edoc_events')).rows.length, 0);
  const src = '00000000-0000-4000-8000-0000000000aa';
  await as(admin, `insert into edoc_documents(kind, receiver_vkn, receiver_name, source_type, source_id) values ('efatura',$1,'A','client_billing',$2)`, [BUYER, src]);
  await assert.rejects(as(admin, `insert into edoc_documents(kind, receiver_vkn, receiver_name, source_type, source_id) values ('efatura',$1,'A','client_billing',$2)`, [BUYER, src]), /one_per_source|duplicate/);
});

test('e-document settings: only the EDOC_ prefix, not the key; incoming commercial invoice is answered within 8 days', async () => {
  await assert.rejects(as(admin, `insert into edoc_settings(provider, env_prefix) values ('foo','SUPABASE_SERVICE_ROLE_KEY')`), /check constraint/);
  await assert.rejects(as(admin, `insert into edoc_settings(provider) values ('foo')`), /check constraint/);
  await assert.rejects(as(worker, `insert into edoc_settings(provider) values ('mock')`), /row-level security/);
  await as(admin, `insert into edoc_settings(provider, env_prefix, sender_vkn) values ('mock', 'EDOC_DENEME', $1)`, [SELLER]);
  const tic = (await one(`insert into edoc_inbox(org_id, scenario, ettn, sender_vkn, sender_name, issue_date) values ($1,'TICARI',gen_random_uuid(),$2,'Tedarikçi',current_date) returning id`, [org, BUYER])).id;
  const tem = (await one(`insert into edoc_inbox(org_id, scenario, ettn, sender_vkn, sender_name, issue_date) values ($1,'TEMEL',gen_random_uuid(),$2,'Tedarikçi',current_date) returning id`, [org, BUYER])).id;
  const old = (await one(`insert into edoc_inbox(org_id, scenario, ettn, sender_vkn, sender_name, issue_date) values ($1,'TICARI',gen_random_uuid(),$2,'Tedarikçi',current_date - 9) returning id`, [org, BUYER])).id;
  await assert.rejects(as(admin, `select public.edoc_answer($1, false, '')`, [tic]), /gerekçesi/);
  await assert.rejects(as(admin, `select public.edoc_answer($1, true)`, [tem]), /Temel/);
  await assert.rejects(as(admin, `select public.edoc_answer($1, true)`, [old]), /8 gün/);
  await assert.rejects(as(worker, `select public.edoc_answer($1, true)`, [tic]), /not allowed/);
  await as(admin, `select public.edoc_answer($1, false, 'Eksik teslim')`, [tic]);
  assert.equal((await one(`select payload->>'accept' a from edoc_outbox where inbox_id=$1`, [tic])).a, 'false');
});
