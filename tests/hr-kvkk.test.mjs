// Block 7 · HR and KVKK: working days, legal leave, consent record, personal-data read log, exit, organisation wall.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user', meta = {}) {
  const { id } = await one('insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id', [`${name}@example.com`, JSON.stringify(meta)]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const rows = async (uid, sql, p) => (await as(uid, sql, p)).rows;

const admin = await user('k_admin', 'admin');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const give = async (uid, code) => as(admin, `insert into member_profiles(org_id,member_id,profile_id)
  select $1, m.id, p.id from org_members m, access_profiles p where m.org_id=$1 and m.user_id=$2 and p.org_id=$1 and p.code=$3`, [org, uid, code]);
const hr = await user('k_hr');
const worker = await user('k_worker');
await give(hr, 'hr_staff');
const emp = (await rows(hr, `insert into hr_employees(reg_no,first_name,last_name,start_date,user_id) values ('10','Ayşe','Kaya','2015-03-01',$1) returning id`, [worker]))[0].id;

test('holidays are seeded and the leave days are counted by the database', async () => {
  assert.ok((await rows(worker, `select * from hr_holidays where day between '2026-01-01' and '2026-12-31'`)).length >= 15);
  // 2026-10-26 Mon … 2026-10-30 Fri: 28 Oct half day, 29 Oct holiday → 3.5 days.
  const l = (await rows(worker, `insert into hr_leaves(employee_id,start_date,end_date,days) values ($1,'2026-10-26','2026-10-30',99) returning days`, [emp]))[0];
  assert.equal(Number(l.days), 3.5, 'the typed number is ignored');
  // Mon 2026-12-14 … Mon 2026-12-21: Saturday is a working day by default, Sunday never → 7.
  assert.equal(Number((await rows(worker, `select hr_working_days('2026-12-14','2026-12-21') d`))[0].d), 7);
  await as(hr, `insert into hr_settings(saturday_workday) values (false)`);
  assert.equal(Number((await rows(worker, `select hr_working_days('2026-12-14','2026-12-21') d`))[0].d), 6);
  await assert.rejects(as(worker, `insert into hr_leaves(employee_id,start_date,end_date,days) values ($1,'2026-12-19','2026-12-20',1)`, [emp]), /no working days/);
  await assert.rejects(as(worker, `insert into hr_holidays(day,name) values ('2026-12-31','x')`), /row-level security/);
  await as(hr, `insert into hr_holidays(day,name) values ('2026-12-31','Firma tatili')`);
});

test('legal annual leave: 14 / 20 / 26 by service, at least 20 under 18 or from 50', async () => {
  const e = async (y, a) => (await one('select hr_leave_entitlement($1,$2) v', [y, a])).v;
  assert.equal(await e(0, 30), 0);
  assert.equal(await e(1, 30), 14);
  assert.equal(await e(5, 30), 14);
  assert.equal(await e(6, 30), 20);
  assert.equal(await e(14, 30), 20);
  assert.equal(await e(15, 30), 26);
  assert.equal(await e(2, 17), 20);
  assert.equal(await e(2, 50), 20);
  assert.equal(await e(16, 55), 26);
  assert.equal(await e(3, null), 14);
  // Started 2015-03-01; 11 anniversaries by 2026-12-12: 5×14 + 6×20 = 190.
  assert.equal(Number((await one(`select hr_leave_earned('2015-03-01', null, '2026-12-12', 14) v`)).v), 190);
  // Born 1971-06-01, started 2020-01-01: 49 at the first anniversary (14), 50 and over at the next five (20 each).
  assert.equal(Number((await one(`select hr_leave_earned('2020-01-01', '1971-06-01', '2026-12-12', 14) v`)).v), 14 + 5 * 20);
  // Contract days above the legal minimum count.
  assert.equal(Number((await one(`select hr_leave_earned('2024-01-01', null, '2026-12-12', 18) v`)).v), 36);
});

test('balance carries unused days over and is seen by the person and HR only', async () => {
  const id = (await rows(worker, `insert into hr_leaves(employee_id,start_date,end_date,days) values ($1,'2026-12-14','2026-12-15',1) returning id`, [emp]))[0].id;
  await as(hr, `update hr_leaves set status='approved' where id=$1`, [id]);
  const b = (await rows(worker, 'select * from hr_leave_balance'))[0];
  assert.equal(b.service_years, 11);
  assert.equal(Number(b.used), 2);
  assert.equal(Number(b.remaining), Number(b.earned) - 2);
  assert.equal(b.next_accrual_on.toISOString().slice(0, 10), '2027-03-01');
  assert.equal(Number(b.next_accrual_days), 20);
  const other = await user('k_other');
  assert.equal((await rows(other, 'select * from hr_leave_balance')).length, 0);
  assert.equal((await rows(hr, 'select * from hr_leave_balance')).length, 1);
});

test('the two sign-up approvals are written as consent records, without IP', async () => {
  const u = await user('k_new', 'user', { consents: [{ kind: 'privacy_notice', version: '2026-12-12' }, { kind: 'terms', version: '2026-12-12' }, { kind: 'bogus', version: '1' }] });
  const c = await rows(u, 'select kind, version from core_consents order by kind');
  assert.deepEqual(c.map((x) => x.kind), ['privacy_notice', 'terms']);
  const cols = (await db.query(`select column_name from information_schema.columns where table_name='core_consents'`)).rows.map((x) => x.column_name);
  assert.ok(!cols.some((x) => /ip/.test(x)));
  await assert.rejects(as(u, `update core_consents set version='x'`), /permission denied/);
  await assert.rejects(as(u, `insert into core_consents(user_id, kind, version) values ($1,'terms','v2')`, [worker]), /row-level security/);
  assert.equal((await rows(worker, 'select * from core_consents')).length, 0, 'others do not see it');
});

test('opening the private part of a card is logged; the person sees who looked, nobody can erase it', async () => {
  await as(hr, `select hr_save_private($1, '1990-05-05', 'Adres', 'Yakını 0500')`, [emp]);
  assert.equal((await rows(hr, 'select * from hr_employee_private')).length, 0, 'HR reads it only through the logged function');
  const p = (await rows(hr, `select * from hr_open_private($1)`, [emp]))[0];
  assert.equal(p.address, 'Adres');
  assert.equal((await rows(worker, `select * from hr_open_private($1)`, [emp])).length, 1, 'own data, not logged');
  const log = await rows(admin, 'select * from core_pii_access_log');
  assert.equal(log.length, 1);
  assert.equal(log[0].actor, hr);
  assert.equal((await rows(worker, 'select * from core_pii_access_log')).length, 1, 'the person sees it');
  const other = await user('k_nosy');
  await assert.rejects(as(other, `select * from hr_open_private($1)`, [emp]), /not authorised/);
  await assert.rejects(as(hr, `delete from core_pii_access_log`), /permission denied/);
  await assert.rejects(as(hr, `insert into core_pii_access_log(org_id, actor, subject_id, fields) values ($1,$2,$3,'{}')`, [org, hr, emp]), /permission denied/);
});

test('privacy request: 30-day deadline set by the database; erase anonymises the HR file', async () => {
  const r = (await rows(worker, `insert into core_privacy_requests(kind, detail, due_on) values ('erase','sil','2099-01-01') returning *`))[0];
  assert.equal((await one(`select due_on = (now() at time zone 'Europe/Istanbul')::date + 30 ok from core_privacy_requests where id=$1`, [r.id])).ok, true, 'the date sent by the person is replaced by today + 30');
  assert.equal((await as(worker, `update core_privacy_requests set status='done' where id=$1`, [r.id])).affectedRows, 0);
  assert.equal((await rows(hr, 'select * from core_privacy_requests')).length, 0, 'HR is not the privacy desk');
  await assert.rejects(as(admin, `update core_privacy_requests set detail='x' where id=$1`, [r.id]), /cannot be changed|does not change|cannot be edited/i);
  assert.equal((await rows(admin, `select core_privacy_erase($1) n`, [r.id]))[0].n, 1);
  const e = await one('select first_name, user_id from hr_employees where id=$1', [emp]);
  assert.equal(e.first_name, 'Anonim'); assert.equal(e.user_id, null);
  assert.equal((await one('select count(*)::int n from hr_employee_private')).n, 0);
  assert.equal((await one('select status from core_privacy_requests where id=$1', [r.id])).status, 'done');
  assert.ok((await rows(admin, 'select * from core_retention_rules')).length >= 5);
});

test('assets follow the person; exit needs them back and then suspends the account', async () => {
  const leaver = await user('k_leaver');
  const e = (await rows(hr, `insert into hr_employees(reg_no,first_name,last_name,start_date,user_id) values ('11','Mehmet','Demir','2024-01-01',$1) returning id`, [leaver]))[0].id;
  const tech = await user('k_tech');
  await give(tech, 'it_staff');
  const a = (await rows(tech, `insert into it_assets(tag, holder, status) values ('L-9','mehmet demir','in_use') returning employee_id`))[0];
  assert.equal(a.employee_id, e, 'free-text name found the card');
  assert.equal((await rows(hr, `select * from hr_employee_holdings($1)`, [e])).length, 1);
  await assert.rejects(as(hr, `select hr_complete_exit($1)`, [e]), /employment end date/);
  await as(hr, `update hr_employees set end_date = core_today() where id=$1`, [e]);
  await assert.rejects(as(hr, `select hr_complete_exit($1)`, [e]), /custody items must be returned/);
  await as(tech, `update it_assets set status='stock', holder=null where tag='L-9'`);
  await assert.rejects(as(worker, `select hr_complete_exit($1)`, [e]), /not authorised/);
  await assert.rejects(as(hr, `update hr_employees set exit_completed_at=now() where id=$1`, [e]), /Complete offboarding/);
  assert.equal((await rows(hr, `select hr_complete_exit($1) r`, [e]))[0].r, 'suspended');
  assert.equal((await one('select status from org_members where user_id=$1', [leaver])).status, 'suspended');
});

test('help desk: targets come from priority; the first answer stamps the response', async () => {
  const t = (await rows(worker, `insert into it_tickets(title, priority, response_due_at) values ('vpn','urgent', now() + interval '9 days') returning *`))[0];
  assert.equal((t.response_due_at - t.created_at) / 36e5, 1);
  assert.equal((t.resolve_due_at - t.created_at) / 36e5, 8);
  const tech = (await one(`select user_id from org_members m join profiles p on p.id=m.user_id where p.email='k_tech@example.com'`)).user_id;
  const x = (await rows(tech, `update it_tickets set status='in_progress', assigned_to=$2 where id=$1 returning first_response_at, assigned_to`, [t.id, tech]))[0];
  assert.ok(x.first_response_at); assert.equal(x.assigned_to, tech);
});

test('organisation wall: another organisation sees none of it', async () => {
  const adminB = await user('k_admin_b');
  await db.query('delete from org_members where user_id=$1', [adminB]);
  const orgB = (await rows(admin, `select create_organization_for('Other Co', 'k_admin_b@example.com') v`))[0].v;
  assert.equal((await rows(adminB, 'select * from core_pii_access_log')).length, 0);
  assert.equal((await rows(adminB, 'select * from core_privacy_requests')).length, 0);
  assert.equal((await rows(adminB, 'select * from core_consents')).length, 0);
  assert.equal((await rows(adminB, 'select * from hr_leave_balance')).length, 0);
  assert.ok((await rows(adminB, 'select * from hr_holidays')).every((h) => h.org_id === orgB), 'own calendar only');
  assert.ok((await rows(adminB, 'select * from hr_holidays')).length > 0, 'a new organisation gets the calendar');
  assert.equal((await rows(adminB, `select * from hr_holidays where name='Firma tatili'`)).length, 0);
  await assert.rejects(as(adminB, `select * from hr_open_private($1)`, [emp]), /not authorised/);
  assert.equal((await rows(adminB, `select * from hr_employee_holdings($1)`, [emp])).length, 0);
  assert.equal((await rows(adminB, 'select * from core_holders_of($1)', ['hr.leaves.decide'])).length, 0);
});

test('a new request still counts days after the leave record lock', async () => {
  const p = await user('k_late');   // two organisations by now: joins by e-mail
  await as(admin, `select add_member_by_email($1, 'k_late@example.com')`, [org]);
  const e = (await rows(hr, `insert into hr_employees(reg_no,first_name,last_name,start_date,user_id) values ('12','Ece','Ak','2020-01-01',$1) returning id`, [p]))[0].id;
  const l = (await rows(p, `insert into hr_leaves(employee_id,start_date,end_date,days) values ($1,'2027-01-04','2027-01-08',1) returning id, days`, [e]))[0];
  assert.equal(Number(l.days), 5);
  const cancel = await db.query(`select 1 from pg_proc where proname='hr_cancel_leave'`);
  if (cancel.rows.length) {
    await as(p, 'select hr_cancel_leave($1)', [l.id]);
    assert.equal((await one('select status from hr_leaves where id=$1', [l.id])).status, 'cancelled');
  }
});
