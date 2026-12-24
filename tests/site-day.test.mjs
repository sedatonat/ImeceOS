// The day on site (0147): an extra-work ticket stays as it was signed and becomes a change, the result of a crew comes from the daily report and the timesheets, and the talk before work is chosen by what is open today.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const S = await import('../src/lib/site-day.ts');
const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), foreman = await user('foreman'), reader = await user('reader');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d, D = (n) => addDays(today, n);
// The foreman writes tickets and talks, and does not see prices; the reader only reads.
const drop = (uid) => db.query(`delete from member_profiles where member_id in (select id from org_members where user_id=$1)`, [uid]);
const profile = async (uid, code, keys) => { await drop(uid); const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id; for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3)', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]); };
await profile(foreman, 'foreman', ['saha.tickets.create', 'saha.daily_reports.create', 'saha.timesheets.create', 'hse.talks.create']); await profile(reader, 'reader', []);
const project = async (no, name) => (await one('insert into projects(job_no, name, org_id) values ($1,$2,$3) returning id', [no, name, org])).id;
const site = await project('S1', 'Site one'), far = await project('S2', 'Site two');
await db.query(`insert into fin_prime_contracts(project_id, number, title, currency, org_id) values ($1,'C-1','Main contract','EUR',$2)`, [site, org]);
const firm = (await one(`insert into vendors(name, org_id) values ('Formwork firm',$1) returning id`, [org])).id;
const PATH = 'M10 20L30 40L50 20';
const ticket = async (uid, p = {}, id = null) => (await as(uid, 'select st_ticket_save($1,$2) id', [id, JSON.stringify({ project: site, work: 'Moved the fence', day: D(-1), lines: [{ kind: 'labour', what: 'Fitter', people: 3, qty: 4 }, { kind: 'machine', what: 'Loader', people: 1, qty: 2 }, { kind: 'material', what: 'Posts', qty: 12, unit: 'pcs' }], ...p })]))[0].id;
const row = (id) => one('select number, status, side, signer, signed_how, currency, event_id, markup_pct::float8 markup_pct from st_tickets where id=$1', [id]);
const price = (uid, id, rates) => as(uid, `insert into st_ticket_prices(line_id, rate) select l.id, r.rate from st_ticket_lines l join jsonb_to_recordset($2) as r(what text, rate numeric) on r.what=l.what where l.ticket_id=$1 on conflict (line_id) do update set rate=excluded.rate`, [id, JSON.stringify(Object.entries(rates).map(([what, rate]) => ({ what, rate })))]);

test('a ticket keeps what was signed: hours, words and name cannot be changed afterwards', async () => {
  const id = await ticket(foreman), t = await row(id);
  assert.match(t.number, /^EW-\d{4}-0001$/); assert.equal(t.status, 'open'); assert.equal(t.currency, 'EUR', 'the currency of the contract');
  assert.deepEqual((await as(reader, 'select what, people::float8 people, total::float8 total, unit from st_ticket_lines where ticket_id=$1 order by sort', [id])).map((l) => [l.what, l.people, l.total, l.unit]), [['Fitter', 3, 12, 'h'], ['Loader', 1, 2, 'h'], ['Posts', null, 12, 'pcs']]);
  await ticket(foreman, { work: 'Moved the fence and the gate' }, id); assert.equal((await one('select count(*)::int n from st_ticket_lines where ticket_id=$1', [id])).n, 3, 'saving again replaces the lines');
  await assert.rejects(ticket(reader), /row-level security/); await assert.rejects(ticket(foreman, { lines: [] }), /at least one line/); await assert.rejects(ticket(foreman, { work: ' ' }), /Write what was done/); await assert.rejects(ticket(foreman, { day: D(1) }), /in the future/);
  await assert.rejects(ticket(foreman, { side: 'firm' }), /violates check/, 'a firm needs a name');
  const sign = (o) => as(foreman, `update st_tickets set status='signed', signer=$2, signer_role='Consultant', signed_at=now(), signed_how='screen', signature=$3 where id=$1 returning id`, [id, o.name ?? 'Inspector', o.path ?? PATH]);
  await assert.rejects(sign({ name: '' }), /violates check/); await assert.rejects(sign({ path: '<svg>' }), /violates check/);
  await sign({}); assert.equal((await row(id)).status, 'signed');
  await assert.rejects(as(admin, `update st_tickets set work='Something else' where id=$1`, [id]), /signed ticket cannot be changed/);
  await assert.rejects(as(admin, 'update st_ticket_lines set qty=99 where ticket_id=$1', [id]), /signed ticket cannot be changed/); await assert.rejects(as(admin, 'delete from st_ticket_lines where ticket_id=$1', [id]), /signed ticket cannot be changed/);
  await assert.rejects(as(admin, 'delete from st_tickets where id=$1', [id]), /cannot be deleted/); await assert.rejects(ticket(foreman, { work: 'x' }, id), /signed ticket cannot be changed/);
  const open = await ticket(foreman); await as(foreman, 'delete from st_tickets where id=$1', [open]); assert.equal((await one('select count(*)::int n from st_ticket_lines where ticket_id=$1', [open])).n, 0, 'a ticket nobody signed may go');
});

test('prices are only for those who may see them; the ticket becomes a change with cost and price', async () => {
  const id = await ticket(foreman, { signature: PATH, signer: 'Inspector', signer_role: 'Consultant' }), work = '03.02';
  assert.equal((await row(id)).status, 'signed', 'signed on the screen in one step');
  await assert.rejects(price(foreman, id, { Fitter: 10 }), /row-level security/); await assert.rejects(as(foreman, 'select st_ticket_pass($1,$2)', [id, work]), /not authorised/);
  await assert.rejects(as(admin, 'select st_ticket_pass($1,$2)', [id, work]), /needs a price/);
  await price(admin, id, { Fitter: 10, Loader: 50, Posts: 5 }); await as(admin, 'update st_tickets set markup_pct=20 where id=$1', [id]);
  assert.deepEqual(await as(admin, 'select lines, priced, cost::float8 cost from st_ticket_sums() where ticket_id=$1', [id]), [{ lines: 3, priced: 3, cost: 280 }]);
  assert.deepEqual(await as(foreman, 'select priced, cost::float8 cost from st_ticket_sums() where ticket_id=$1', [id]), [{ priced: 0, cost: 0 }], 'no price for the foreman');
  await assert.rejects(as(admin, 'select st_ticket_pass($1,$2)', [id, ' ']), /Choose the work item/);
  const ce = (await as(admin, 'select st_ticket_pass($1,$2) id', [id, work]))[0].id;
  const e = await one('select number, title, origin, scope, ce_type, aware_date::text aware, origin_ref from fin_change_events where id=$1', [ce]);
  assert.equal(e.number, 'CE-0001'); assert.deepEqual([e.origin, e.scope, e.ce_type, e.aware], ['CLIENT', 'out', 'owner_change', D(-1)], 'the day of the work starts the days of notice'); assert.equal(e.origin_ref, (await row(id)).number);
  assert.deepEqual((await db.query('select cost_type, rom_cost::float8 c, rom_revenue::float8 r, wps_code w from fin_change_event_lines where event_id=$1 order by 1', [ce])).rows, [{ cost_type: 'EQP', c: 100, r: 120, w: work }, { cost_type: 'LAB', c: 120, r: 144, w: work }, { cost_type: 'MAT', c: 60, r: 72, w: work }]);
  assert.equal((await one('select count(*)::int n from ct_evidence where event_id=$1 and ref_id=$2', [ce, id])).n, 1, 'the signed ticket is evidence');
  await assert.rejects(as(admin, 'select st_ticket_pass($1,$2)', [id, work]), /signed or refused/); await assert.rejects(as(admin, `update st_tickets set status='signed' where id=$1`, [id]), /already become a change/);
  // The next ticket gets the last rates as a proposal and can join the same change.
  const next = await ticket(foreman); assert.deepEqual((await as(admin, 'select l.what, h.rate::float8 rate from st_rate_hints($1) h join st_ticket_lines l on l.id=h.line_id order by 1', [next])).map((h) => [h.what, h.rate]), [['Fitter', 10], ['Loader', 50], ['Posts', 5]]);
  await assert.rejects(as(admin, 'select st_ticket_pass($1,$2,$3)', [next, work, ce]), /signed or refused/);
  await assert.rejects(as(foreman, `update st_tickets set status='refused' where id=$1`, [next]), /violates check/, 'a refusal needs its reason');
  await as(foreman, `update st_tickets set status='refused', reason='Says it is in the contract' where id=$1`, [next]); await price(admin, next, { Fitter: 10, Loader: 50, Posts: 5 });
  await as(admin, 'select st_ticket_pass($1,$2,$3)', [next, work, ce]); assert.equal((await one('select count(*)::int n from fin_change_event_lines where event_id=$1', [ce])).n, 6, 'a refused ticket can be claimed too');
  await db.query(`update fin_change_events set status='closed' where id=$1`, [ce]);
  // Work a firm did for us is only a cost, on its own order.
  const po = (await one(`insert into po(number, title, project_id, vendor_id, status, org_id, created_by) values ('SC-1','Formwork',$1,$2,'approved',$3,$4) returning id`, [site, firm, org, admin])).id;
  const theirs = await ticket(foreman, { side: 'firm', vendor: firm, lines: [{ kind: 'labour', what: 'Carpenter', people: 2, qty: 5 }], signature: PATH, signer: 'Site chief' }); await price(admin, theirs, { Carpenter: 8 });
  await assert.rejects(as(admin, 'select st_ticket_pass($1,$2,$3)', [theirs, work, ce]), /open change of the same project/);
  const own = (await as(admin, 'select st_ticket_pass($1,$2) id', [theirs, work]))[0].id;
  assert.deepEqual(await one('select e.scope, e.ce_type, l.cost_type, l.po_id, l.rom_cost::float8 c, l.rom_revenue::float8 r from fin_change_events e join fin_change_event_lines l on l.event_id=e.id where e.id=$1', [own]), { scope: 'in', ce_type: 'contingency', cost_type: 'SUB', po_id: po, c: 80, r: 0 });
});

const job = async (name, unit, hours, crew, code = null, p = site) => (await as(admin, 'insert into st_jobs(project_id, name, unit, hours, crew, work_code) values ($1,$2,$3,$4,$5,$6) returning id', [p, name, unit, hours, crew, code]))[0].id;
const sheet = (p, day, crew, n, hours = 8) => db.query(`insert into timesheets(project_id, work_date, crew, trade, headcount, hours, org_id) values ($1,$2,$3,'formwork',$4,$5,$6)`, [p, day, crew, n, hours, org]);
const results = async (from, to, p = site, uid = reader) => (await as(uid, 'select work_date::text d, crew, vendor_id, people::float8 people, spent::float8 spent, extra::float8 extra, earned::float8 earned, lost::float8 lost, reason from st_results($1,$2,$3) order by 1, 2', [from, to, p]));

test('yesterday: hours the finished work should have taken against hours spent, without the hours of extra work', async () => {
  const forms = await job('Formwork', 'm2', 1.2, 'Carpenters', '03.01'), props = await job('Props', 'pcs', 0.3, 'Carpenters'), foreign = await job('Pipes', 'm', 1, 'Fitters', null, far);
  await assert.rejects(as(foreman, `insert into st_jobs(project_id, name, unit, hours) values ($1,'x','m',1)`, [site]), /row-level security/);
  await as(admin, 'insert into st_crews(project_id, crew, vendor_id) values ($1,$2,$3)', [site, 'Carpenters', firm]);
  const day = D(-2); await sheet(site, day, 'Carpenters', 10); await sheet(site, day, 'Cleaners', 4); await sheet(site, D(-1), 'Carpenters', 10);
  assert.equal((await one(`select vendor_id from timesheets where crew='Carpenters' and work_date=$1`, [day])).vendor_id, firm, 'the timesheet knows the firm of the crew');
  const save = (uid, d, rows) => as(uid, 'select st_day_save($1,$2,$3) id', [site, d, JSON.stringify(rows)]).then((r) => r[0].id);
  await assert.rejects(save(reader, day, []), /not authorised/); await assert.rejects(save(foreman, D(1), []), /in the future/);
  const report = await save(foreman, day, [{ crew: 'Carpenters', out: [{ job: forms, qty: 60 }, { job: props, qty: 40 }, { job: foreign, qty: 500 }], reason: 'material', lost: 6, note: 'Plywood came at noon' }]);
  assert.deepEqual((await db.query('select category, description, qty::float8 q, unit, wps_code w from daily_report_lines where report_id=$1 order by category, description', [report])).rows, [{ category: 'delay', description: 'Plywood came at noon', q: 6, unit: 'h', w: null }, { category: 'progress', description: 'Formwork', q: 60, unit: 'm2', w: '03.01' }, { category: 'progress', description: 'Props', q: 40, unit: 'pcs', w: null }], 'the job of another site is left out');
  assert.deepEqual(await results(day, day), [{ d: day, crew: 'Carpenters', vendor_id: firm, people: 10, spent: 80, extra: 0, earned: 84, lost: 6, reason: 'material' }, { d: day, crew: 'Cleaners', vendor_id: null, people: 4, spent: 32, extra: 0, earned: null, lost: null, reason: null }]);
  const words = async () => (await one('select description from daily_report_lines where report_id=$1 and reason is not null', [report])).description;
  await save(foreman, day, [{ crew: 'Carpenters', out: [{ job: forms, qty: 60 }], reason: 'material', lost: 4 }]); assert.equal(await words(), 'Plywood came at noon', 'the words stay as long as the reason stays');
  assert.deepEqual((await as(reader, 'select reason, hours::float8 h, times from st_lost_hours($1,$2,$3)', [day, day, site])), [{ reason: 'material', h: 4, times: 1 }]); assert.equal((await as(reader, 'select * from st_lost_hours($1,$2,$3)', [day, day, far])).length, 0);
  await save(foreman, day, [{ crew: 'Carpenters', out: [{ job: forms, qty: 60 }], reason: 'weather', lost: 4 }]); assert.equal(await words(), 'Carpenters', 'another reason has not been explained yet');
  assert.deepEqual((await as(reader, 'select people::float8 p, spent::float8 s, measured::float8 m, earned::float8 e, crews, measured_crews mc from st_site_days($1,$1)', [day])), [{ p: 14, s: 112, m: 80, e: 72, crews: 2, mc: 1 }], 'the day of a site: only crews with a quantity are measured');
  assert.equal(await save(foreman, day, [{ crew: 'Carpenters', out: [{ job: forms, qty: 50 }] }]), report, 'the same report'); assert.equal((await results(day, day))[0].earned, 60, 'saving again replaces the figures of this crew');
  await ticket(foreman, { day, crew: 'Carpenters', lines: [{ kind: 'labour', what: 'Carpenter', people: 2, qty: 5 }, { kind: 'machine', what: 'Saw', people: 1, qty: 5 }] }); assert.equal((await results(day, day))[0].extra, 10, 'hours on a ticket do not count against the crew');
  await save(foreman, D(-1), [{ crew: 'Carpenters', out: [{ job: forms, qty: 50 }, { job: props, qty: 100 }] }]);
  const real = Object.fromEntries((await as(reader, 'select job_id, qty::float8 q, hours::float8 h from st_job_rates($1,$2)', [D(-30), site])).map((r) => [r.job_id, [r.q, r.h]]));
  assert.deepEqual(real[forms], [100, 70 + Math.round(80 * 60 / 90 * 10) / 10], 'the hours of a day are shared out over its jobs'); assert.deepEqual(real[props], [100, Math.round(80 * 30 / 90 * 10) / 10]);
  assert.deepEqual((await as(reader, `select unit, qty::float8 q, per_unit::float8 u from td_own_rates('03')`)).filter((r) => r.unit === 'm2'), [{ unit: 'm2', q: 100, u: 1.233 }], 'the estimator sees what it really took');
  await db.query(`update daily_reports set status='approved' where id=$1`, [report]); await assert.rejects(save(foreman, day, [{ crew: 'Carpenters', out: [{ job: forms, qty: 90 }] }]), /approved daily report cannot be changed/);
  await as(admin, 'insert into st_rates(project_id, hour_cost, currency) values ($1, 18, $2)', [site, 'EUR']); assert.equal((await as(foreman, 'select * from st_rates')).length, 0, 'the cost of an hour is a price'); assert.equal((await as(admin, 'select * from st_rates')).length, 1);
});

test('what to talk about today: open permits and fresh incidents first, not what was told last week', async () => {
  const topic = Object.fromEntries((await db.query('select code, id from hse_topics')).rows.map((t) => [t.code, t.id])); assert.ok(Object.keys(topic).length >= 20, 'every organisation starts with topics');
  const best = async (p = site) => (await as(reader, 'select t.code, a.permits, a.events, a.weather from hse_talk_advice($1) a join hse_topics t on t.id=a.topic_id order by a.score desc, t.code', [p]));
  await db.query(`insert into work_permits(project_id, number, permit_type, status, valid_from, valid_to, org_id) values ($1,'WP-2026-0001','hot','open',now(),now()+interval '6 hours',$2), ($1,'WP-2026-0002','lifting','closed',now(),now()+interval '6 hours',$2)`, [site, org]);
  assert.equal((await best())[0].code, 'hot_work'); assert.equal((await best(far))[0].permits, 0, 'the permits of another site do not count');
  await db.query(`insert into hse_events(project_id, number, event_date, event_type, description, org_id) values ($1,'HSE-2026-0001',$2,'near_miss','Vinç sapanı koptu, yük yere düştü',$3), ($1,'HSE-2026-0002',$2,'first_aid','Kanca elini sıyırdı',$3)`, [site, D(-3), org]);
  const now = await best(); assert.equal(now[0].code, 'crane'); assert.equal(now[0].events, 2);
  const talk = (uid, code, o = {}) => as(uid, 'insert into hse_talks(project_id, held_on, topic_id, title, crew, led_by, people) values ($1,$2,$3,$4,$5,$6,$7) returning id', [site, o.day ?? today, topic[code], code, o.crew ?? null, 'Foreman', 12]);
  await assert.rejects(talk(reader, 'crane'), /row-level security/); await talk(foreman, 'crane'); assert.equal((await best())[0].code, 'hot_work', 'told today, so the next one comes first');
  await db.query(`insert into daily_reports(project_id, report_date, weather, temp_min, org_id) values ($1,$2,'Karlı',-4,$3)`, [far, today, org]); const cold = await best(far); assert.equal(cold[0].code, 'cold'); assert.equal(cold[0].weather, 'cold');
  assert.ok(cold.findIndex((t) => t.code === 'heat') > cold.length - 6, 'heat is no topic on a day with frost');
  await assert.rejects(as(foreman, `update hse_topics set title='x' where code='crane' returning id`).then((r) => { if (!r.length) throw new Error('nothing changed'); }), /nothing changed/);
});

test('from the phone: a signed ticket, a talk, and quantities with the daily report', async () => {
  const send = (uid, kind, data, id = randomUUID()) => as(uid, 'select field_submit($1,$2,$3,now()) r', [id, kind, JSON.stringify(data)]).then((r) => r[0].r);
  const start = (await as(foreman, 'select field_start() s'))[0].s; assert.equal(start.can.ticket, true); assert.equal(start.can.talk, true); assert.equal(start.can.instruction, false);
  assert.deepEqual(start.more.jobs.filter((j) => j.p === site).map((j) => j.name), ['Formwork', 'Props']); assert.deepEqual(start.more.firms, [{ p: site, id: firm, name: 'Formwork firm' }]); assert.ok(start.more.topics.length >= 20); assert.equal(start.more.advice.filter((a) => a.p === site).length, 3);
  assert.ok(start.more.signers.some((s) => s.name === 'Inspector'));
  const none = (await as(reader, 'select field_start() s'))[0].s; assert.deepEqual([none.more.jobs, none.more.topics, none.more.firms], [[], [], []], 'nothing for people without the right');
  const id = randomUUID(), data = { project: site, text: 'Opened a hole for the pipe', lines: [{ kind: 'labour', what: 'Worker', people: 2, qty: 3 }], signer: 'Inspector', signature: PATH }, a = await send(foreman, 'ticket', data, id), b = await send(foreman, 'ticket', data, id);
  assert.deepEqual(a, b, 'sent twice, written once'); assert.equal(a.type, 'st_ticket'); assert.equal((await row(a.record)).status, 'signed');
  await assert.rejects(send(foreman, 'ticket', { ...data, signer: '' }), /name of the person who signs/); await assert.rejects(send(reader, 'ticket', data), /row-level security/);
  const talk = await send(foreman, 'talk', { project: site, topic: start.more.topics[0].id, people: 14, crew: 'Carpenters', text: 'Two people asked for gloves' }); assert.deepEqual(await one('select title, people, crew, led_by, note from hse_talks where id=$1', [talk.record]), { title: start.more.topics[0].tr, people: 14, crew: 'Carpenters', led_by: 'foreman@example.com', note: 'Two people asked for gloves' });
  await assert.rejects(send(foreman, 'talk', { project: site, people: 0 }), /how many people/);
  await as(foreman, 'select field_photo($1,$2,10)', [id, `${org}/st_ticket/${a.record}/${id}-0.jpg`]); assert.equal((await one(`select count(*)::int n from attachments where doc_type='st_ticket' and doc_id=$1`, [a.record])).n, 1);
  const forms = start.more.jobs.find((j) => j.name === 'Formwork').id, day = await send(foreman, 'daily', { project: site, date: today, text: 'Formwork on floor 3', hours: 8, crews: [{ crew: 'Carpenters', n: 6 }], out: [{ crew: 'Carpenters', out: [{ job: forms, qty: 44 }] }] });
  assert.equal(day.type, 'daily_report'); const r = (await results(today, today)).find((x) => x.crew === 'Carpenters'); assert.equal(r.spent, 48); assert.equal(r.earned, 52.8);
});

test('the figures on the screens', () => {
  const t = (status, day) => ({ status, work_date: D(day) }), r = (o) => ({ people: 5, spent: 40, extra: 0, earned: 40, ...o });
  assert.deepEqual([S.lateToSign(t('open', -1), today), S.lateToSign(t('open', -2), today), S.lateToSign(t('signed', -9), today)], [false, true, false]);
  assert.deepEqual([S.lateToPass(t('signed', -5), today), S.lateToPass(t('refused', -6), today), S.lateToPass(t('open', -9), today)], [false, true, false]);
  assert.deepEqual(S.ticketHours([{ kind: 'labour', total: 12 }, { kind: 'labour', total: '3' }, { kind: 'machine', total: 2 }, { kind: 'material', total: 90 }]), { labour: 15, machine: 2, material: 1 });
  assert.equal(S.balance(r({ earned: 44, extra: 8 })), 12); assert.equal(S.balance(r({ earned: null })), null);
  assert.deepEqual([S.verdict(null, 40), S.verdict(42, 40), S.verdict(41, 40), S.verdict(30, 40), S.verdict(10, 0)], ['none', 'won', 'level', 'lost', 'none']);
  const day = S.sumDay([r({}), r({ earned: null, spent: 60 }), r({ earned: 20, extra: 10 })]); assert.deepEqual([day.people, day.spent, day.extra, day.measured, day.earned, day.balance, day.crews], [15, 130, 10, 70, 60, -10, 3]);
  assert.deepEqual(S.lastDays('2026-03-01', 3), ['2026-02-27', '2026-02-28', '2026-03-01']); assert.equal(Math.round(S.drift(1.2, 1.5)), 25); assert.equal(S.drift(0, 5), 0);
  assert.deepEqual(S.topReasons([{ reason: 'weather', hours: 3, times: 1 }, { reason: 'material', hours: 2, times: 1 }, { reason: 'material', hours: '4', times: 2 }]), [{ reason: 'material', hours: 6, times: 3 }, { reason: 'weather', hours: 3, times: 1 }]);
  const crew = { project_id: site, crew: 'Carpenters' }, talks = [{ project_id: site, crew: null, held_on: D(-1) }, { project_id: site, crew: 'Fitters', held_on: D(0) }, { project_id: site, crew: 'Carpenters', held_on: D(-8) }, { project_id: far, crew: null, held_on: D(0) }];
  assert.deepEqual(S.heard(crew, talks, today), [0, 0, 1, 1]); assert.deepEqual(S.silent([crew, { project_id: 'x', crew: 'Y' }], talks, today).map((c) => c.crew), ['Y']);
});

test('every record that offers files has a right behind it', async () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(`${d}/${f.name}`) : f.name.endsWith('.tsx') ? [`${d}/${f.name}`] : []));
  const types = new Set(walk('src/app').flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/<Files\b[^>]*?\btype=(?:"(\w+)"|\{([^}]+)\})/g)].flatMap((m) => (m[1] ? [m[1]] : [...m[2].matchAll(/'(\w+)'/g)].map((x) => x[1])))));
  assert.ok(types.size >= 10, 'found the places'); for (const t of types) assert.ok((await one('select core_file_perm($1) p', [t])).p, `core_file_perm does not know ${t}: files of this record are refused`);
});
