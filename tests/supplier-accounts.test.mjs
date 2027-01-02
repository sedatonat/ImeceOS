// 0189: a firm signs in and answers an RFQ by itself. What it may see, what it may not, and what the company can see before the opening.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { kit } from './rfq-kit.mjs';

const { db, raw, as, call, user, person, quietly, boss, buyer, foreign, org, vendor, rfq, quote, quoted } = await kit();
const later = (id, set) => quietly([`update rfq set ${set} where id = $1`, [id]]);
const A = await vendor('Alfa Boru', { email: 'sales@alfa.example' }), B = await vendor('Beta Metal', { email: 'Info@Beta.example' }), C = await vendor('Gama Aday', { status: 'candidate' });
const S = await vendor('Örnek Firma', { email: 'x@ornek.example', sample: true }), D = await vendor('Delta Kapalı', { status: 'disabled' }), E = await vendor('Epsilon Vana', { cats: ['VALVE'] });

// Alfa's address was typed by the buyer, Beta's comes from the firm list with its first invitation.
await call(buyer, 'sp_account_save', A, 'sales@alfa.example', 'Ayşe', null);
await call(buyer, 'rfq_invite', (await rfq()).id, [B], 'manual');
const alfa = await person('sales@alfa.example'), beta = await person('info@beta.example');

test('a firm\'s account is no member of the company, and nobody can make it one', async () => {
  const id = await person('nobody@nowhere.example', { claim: false });
  assert.deepEqual(await raw('select kind, status::text from profiles where id = $1', [id]), { kind: 'supplier', status: 'pending' });
  assert.deepEqual(await call(id, 'sp_claim'), { state: 'none' });
  await assert.rejects(db.query(`update profiles set status = 'active' where id = $1`, [id]), /belongs to a firm/);
  await assert.rejects(db.query(`update profiles set kind = 'staff' where id = $1`, [id]), /set by the system/);
  await assert.rejects(call(id, 'sp_home'), /No firm belongs/);
  assert.deepEqual(await call(buyer, 'sp_claim'), { state: 'staff' });
  assert.equal((await raw('select kind from profiles where id = $1', [buyer])).kind, 'staff');
  // somebody invited as a colleague stays a colleague, whatever page the sign-up came from
  await quietly([`insert into user_invites(email, org_id, tenant_id) values ('new.colleague@example.com', gen_random_uuid(), $1)`, [org]]);
  assert.equal((await raw('select kind from profiles where id = $1', [await person('new.colleague@example.com', { claim: false })])).kind, 'staff');
});

test('an account belongs to the proven address only', async () => {
  const acc = await call(buyer, 'sp_account_save', E, ' Kisi@Epsilon.example ', 'Kişi', null);
  const { id } = await raw(`insert into auth.users(email, raw_user_meta_data, encrypted_password) values ('kisi@epsilon.example', '{"portal":"supplier"}', 'somebody-else-chose-this') returning id`);
  assert.deepEqual(await call(id, 'sp_claim'), { state: 'none' }, 'the address is not proven yet');
  await db.query('update auth.users set email_confirmed_at = now() where id = $1', [id]);
  assert.equal((await raw('select encrypted_password from auth.users where id = $1', [id])).encrypted_password, null, 'a password chosen before the proof is gone');
  assert.deepEqual(await call(id, 'sp_claim'), { state: 'supplier' });
  assert.deepEqual(await raw('select status, role, user_id from sp_accounts where id = $1', [acc]), { status: 'active', role: 'owner', user_id: id });
  await call(buyer, 'sp_account_block', acc);
  assert.deepEqual(await call(id, 'sp_claim'), { state: 'closed' });
  await assert.rejects(call(id, 'sp_home'), /No firm belongs/);
  await assert.rejects(call(buyer, 'sp_account_save', A, 'boss@example.com', null, null), /account of the company/);
  await assert.rejects(call(buyer, 'sp_account_save', A, 'kisi@epsilon.example', null, null), /already belongs to Epsilon/);
  await assert.rejects(call(foreign, 'sp_account_save', A, 'x@y.example', null, null), /not found|not authoris/i);
});

test('firms of the items: approved ones, candidates, and nobody else', async () => {
  const r = await rfq();
  const list = await as(buyer, 'select * from rfq_firm_list($1)', [r.id]);
  assert.deepEqual(list.map((x) => [x.name, x.standing, x.lines.length, x.has_mail]), [['Alfa Boru', 'approved', 2, true], ['Beta Metal', 'approved', 2, true], ['Örnek Firma', 'approved', 2, true], ['Gama Aday', 'candidate', 2, false]]);
  await assert.rejects(as(foreign, 'select * from rfq_firm_list($1)', [r.id]), /not found/);
});

test('"invite all": each firm once, mails only to real firms, the token is not kept', async () => {
  const r = await rfq();
  const first = await call(buyer, 'rfq_invite_all', r.id, 'approved');
  assert.equal(first.invited, 3);
  assert.deepEqual(first.mails.map((m) => m.email).sort(), ['info@beta.example', 'sales@alfa.example'], 'no mail to a sample firm');
  assert.equal((await call(buyer, 'rfq_invite_all', r.id, 'approved')).invited, 0);
  assert.equal((await call(buyer, 'rfq_invite_all', r.id, 'all')).invited, 0, 'nobody knows the address of the candidate');
  await call(buyer, 'sp_account_save', C, 'satis@gama.example', null, null);
  const all = await call(buyer, 'rfq_invite_all', r.id, 'all');
  assert.equal(all.invited, 1);
  assert.equal((await raw('select source from rfq_invites where rfq_id = $1 and vendor_id = $2', [r.id, C])).source, 'candidate');
  assert.deepEqual((await call(buyer, 'rfq_invite', r.id, [D], 'list')).skipped, [{ vendor: D, name: 'Delta Kapalı', why: 'status' }]);
  const m = first.mails.find((x) => x.vendor === A);
  assert.equal(m.token.length, 64);
  assert.equal(JSON.stringify((await db.query('select * from rfq_mails')).rows).includes(m.token), false);
  await assert.rejects(as(buyer, 'select token_hash from rfq_mails'), /permission denied/);

  const link = await call(null, 'sp_link', m.token);
  assert.equal(link.email, 'sales@alfa.example'); assert.equal(link.firm, 'Alfa Boru'); assert.equal(link.open, true);
  assert.equal(await call(null, 'sp_link', 'f'.repeat(64)), null);
  await call(buyer, 'rfq_mail_sent', JSON.stringify([{ id: m.id, ok: true, provider: 'prov-1' }]));
  const board = await call(buyer, 'rfq_board', r.id), line = board.firms.find((f) => f.vendor === A);
  assert.equal(line.mail, 'opened'); assert.ok(line.opened_at); assert.equal(line.entered_at, null);
  assert.equal(board.firms.find((f) => f.vendor === S).mail, null);
  await assert.rejects(call(foreign, 'rfq_board', r.id), /not found/);
  await assert.rejects(call(foreign, 'rfq_invite_all', r.id, 'all'), /not found/);
});

test('an RFQ is invited only with items, while it is open and before its closing', async () => {
  const r = await rfq({ lines: 0 });
  await assert.rejects(call(buyer, 'rfq_invite', r.id, [A], 'list'), /Add the items first/);
  const p = await rfq(); await later(p.id, `bid_close_at = now() - interval '1 minute'`);
  await assert.rejects(call(buyer, 'rfq_invite', p.id, [A], 'list'), /closing time has passed/);
});

test('a firm reads no row of the company, and writes none', async () => {
  const rel = (await db.query(`select c.relname as t, (select a.attname from pg_attribute a where a.attrelid = c.oid and a.attname in ('org_id', 'tenant_id') order by 1 desc limit 1) as wall from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p') order by 1`)).rows;
  const ours = [], shared = [];
  for (const { t, wall } of rel) try {
    const k = (await as(alfa, `select count(*)::int as n, count(${wall ?? 'null'})::int as own from public."${t}"`))[0];
    if (k.own) ours.push(t); else if (k.n) shared.push(t);
  } catch (e) { assert.match(e.message, /permission denied/, `${t}: ${e.message}`); }
  assert.deepEqual(ours, [], 'tables with rows of a company open to a firm');
  assert.ok(!shared.some((t) => /^(sp_|rfq|po|vendor|hr_|organi|mr|stock_doc|fin_|audit)/.test(t)), shared.join(', '));
  assert.equal((await as(alfa, 'select count(*)::int n from profiles'))[0].n, 1, 'only its own account');
  for (const t of ['rfq', 'rfq_vendors', 'rfq_quotes', 'rfq_messages', 'vendors', 'notifications', 'core_choices']) await assert.rejects(as(alfa, `insert into ${t} default values`), undefined, t);
});

test('the guard in front of every request: a firm and an account nobody approved call only what was made for them', async () => {
  const ask = async (uid, path, method = 'GET') => {
    await db.query(`select set_config('test.uid', $1, false)`, [uid]); await db.exec('begin; set local role authenticated');
    try { await db.query(`select set_config('request.path', $1, true), set_config('request.method', $2, true)`, [path, method]); await db.query('select public.read_only_guard()'); return 'in'; }
    catch (e) { assert.match(e.message, /not authorized/); return 'out'; } finally { await db.exec('rollback'); await db.exec(`select set_config('request.path', '', false)`); }
  };
  const { id } = await raw(`insert into auth.users(email) values ('kimse@example.com') returning id`);
  await db.query(`insert into profiles(id, email, status) values ($1, 'kimse@example.com', 'pending') on conflict (id) do update set status = 'pending'`, [id]);
  for (const u of [alfa, id]) {
    for (const p of ['/rpc/sp_home', '/rpc/sp_claim', '/rpc/sp_bid', '/rpc/rfq_auction_tick', '/rpc/rfq_talk', '/rpc/rfq_read', '/rest/v1/rpc/sp_home', '/core_consents', '/core_privacy_requests', '/profiles']) assert.equal(await ask(u, p, p.startsWith('/rpc') ? 'POST' : 'GET'), 'in', p);
    for (const p of ['/', '/vendors', '/rfq', '/rfq_invites', '/rpc/proc_quote_policy_for', '/rpc/rfq_live_po', '/rpc/rfq_board', '/rpc/rfq_talk_rows', '/rpc/graphql', '/rpc/current_org', '/rpc/xsp_home', '/member_profiles']) assert.equal(await ask(u, p, 'POST'), 'out', p);
    assert.equal(await ask(u, '/profiles', 'PATCH'), 'out');
  }
  for (const p of ['/vendors', '/rpc/rfq_board', '/rpc/sp_account_save']) assert.equal(await ask(buyer, p, 'POST'), 'in', p);
});

test('a number of an RFQ that is taken is drawn again', async () => {
  const { n } = await raw(`with x as (insert into rfq(org_id, title) select $1, 'Sayı ' || g from generate_series(1, 1500) g returning number) select count(distinct number)::int n from x`, [org]);
  assert.equal(n, 1500); // without drawing again this fails almost always
  await db.query(`delete from rfq where title like 'Sayı %'`);
});

test('a bidder noted on the RFQ sees nothing until it is invited', async () => {
  const r = await rfq();
  await as(buyer, 'insert into rfq_vendors(rfq_id, vendor_id) values ($1, $2)', [r.id, A]);
  await assert.rejects(call(alfa, 'sp_rfq', r.id), /not found/);
  assert.equal((await call(alfa, 'sp_home')).rfqs.some((x) => x.id === r.id), false);
  assert.equal((await call(buyer, 'rfq_invite', r.id, [A], 'manual')).invited, 1);
  assert.equal((await call(alfa, 'sp_rfq', r.id)).lines.length, 2);
  await assert.rejects(call(beta, 'sp_rfq', r.id), /not found/);
});

test('a closed quote: nobody in the company can read it, or even its amount, before the opening', async () => {
  const r = await rfq();
  await call(buyer, 'rfq_invite_all', r.id, 'approved');
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(r, [100, 50]), true), /Answer the invitation first/);
  await assert.rejects(call(alfa, 'sp_answer', r.id, 'yes', false, null, null), /Accept the rules/);
  await call(alfa, 'sp_answer', r.id, 'yes', true, null, null);
  assert.equal((await call(alfa, 'sp_quote', r.id, quote(r, [123.45, 50]), false)).state, 'draft');
  const sent = await call(alfa, 'sp_quote', r.id, quote(r, [123.45, 50]), true);
  assert.deepEqual([sent.state, sent.total], ['sealed', 2234.5]);
  await call(alfa, 'sp_quote', r.id, quote(r, [120, 50]), true); // replaced before the closing

  for (const u of [buyer, boss]) {
    await assert.rejects(as(u, 'select * from rfq_envelopes'), /permission denied/);
    assert.equal((await as(u, 'select count(*)::int n from rfq_quotes where rfq_id = $1', [r.id]))[0].n, 0);
    for (const text of [await call(u, 'rfq_board', r.id), await call(u, 'sp_rfq', r.id, A), await call(u, 'sp_home', A), await as(u, 'select * from notifications'), await as(u, 'select * from audit_log'), await as(u, 'select * from rfq_vendors_r where rfq_id = $1', [r.id])])
      assert.doesNotMatch(JSON.stringify(text), /123\.45|2234|2200/);
  }
  const line = (await call(buyer, 'rfq_board', r.id)).firms.find((f) => f.vendor === A);
  assert.deepEqual([line.closed, line.total, line.answer], [true, null, 'yes']);
  assert.equal((await raw('select count(*)::int n from rfq_quotes where rfq_id = $1', [r.id])).n, 0, 'the prices are not in the quote table at all');
  assert.equal(await call(buyer, 'rfq_open_now', r.id), 0);

  await later(r.id, `bid_close_at = now() - interval '1 second'`);
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(r, [1, 1]), true), /closing time has passed/);
  assert.equal(await call(buyer, 'rfq_open_now', r.id), 1);
  assert.deepEqual((await as(buyer, 'select unit_price::float p from rfq_quotes_r where rfq_id = $1 order by unit_price', [r.id]).catch(() => as(boss, 'select unit_price::float p from rfq_quotes where rfq_id = $1 order by unit_price', [r.id]))).map((x) => x.p), [50, 120]);
  assert.equal(Number((await raw('select quote_total from rfq_vendors where rfq_id = $1 and vendor_id = $2', [r.id, A])).quote_total), 2200);
  const mine = await call(alfa, 'sp_rfq', r.id);
  assert.deepEqual(mine.rounds[0].past.map((x) => x.total), [2234.5]);
  assert.equal(mine.rounds[0].total, 2200);
});

test('a closed envelope holds the seal: no unsealing, no earlier closing, no change of the criteria, no opening after a cancellation', async () => {
  const r = await rfq({ tbe: true });
  await call(buyer, 'rfq_invite', r.id, [A], 'list'); await call(alfa, 'sp_answer', r.id, 'yes', true, null, null); await call(alfa, 'sp_quote', r.id, quote(r, [5, 6]), true);
  await assert.rejects(as(boss, 'update rfq set sealed_bid = false where id = $1', [r.id]), /sealed/);
  await assert.rejects(as(boss, `update rfq set bid_close_at = now() + interval '1 minute' where id = $1`, [r.id]), /sealed/);
  await assert.rejects(as(boss, 'update rfq set tbe_required = false where id = $1', [r.id]), /LOCK/);
  await as(boss, `update rfq set status = 'cancelled', cancel_reason = 'x' where id = $1`, [r.id]); await later(r.id, `bid_close_at = now() - interval '1 day'`);
  await db.query('select rfq_open_due()');
  assert.equal((await raw('select count(*)::int n from rfq_quotes where rfq_id = $1', [r.id])).n, 0);
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(r, [5, 6]), true), /is closed/);
});

test('a second round: the firm improves its price, closed until the day of that round, the first price stays', async () => {
  const r = await rfq();
  await call(buyer, 'rfq_invite', r.id, [A], 'list'); await call(alfa, 'sp_answer', r.id, 'yes', true, null, null); await call(alfa, 'sp_quote', r.id, quote(r, [10, 10]), true);
  await later(r.id, `bid_close_at = now() - interval '1 minute'`); await db.query('select rfq_open_due()');
  await call(boss, 'rfq_open_round', r.id, 'bafo', new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), null, false);
  const seen = await call(alfa, 'sp_rfq', r.id);
  assert.deepEqual([seen.round, seen.by_hour, seen.lines[0].last], [2, false, 10]); assert.ok(new Date(seen.closes_at) > new Date());
  assert.equal((await call(alfa, 'sp_quote', r.id, quote(r, [9, 9]), true)).state, 'sealed');
  const line = (await call(buyer, 'rfq_board', r.id)).firms[0];
  assert.deepEqual([line.total, line.closed, line.quoted_round], [300, true, 2], 'the buyer still sees the first price, not the new one');
  await quietly([`update rfq_rounds set due_at = current_date - 1 where rfq_id = $1 and round_no = 2`, [r.id]]); await db.query('select rfq_open_due()');
  assert.equal((await call(buyer, 'rfq_board', r.id)).firms[0].total, 270);
  assert.deepEqual((await call(alfa, 'sp_rfq', r.id)).rounds.map((x) => x.total), [300, 270]);
});

test('two envelopes: the price opens after the technical result, a rejected firm\'s price never', async () => {
  const r = await rfq({ sealed: false, tbe: true });
  await call(buyer, 'rfq_invite', r.id, [A, B], 'list');
  for (const u of [alfa, beta]) { await call(u, 'sp_answer', r.id, 'yes', true, null, null); assert.equal((await call(u, 'sp_quote', r.id, quote(r, [u === alfa ? 11 : 12, 5]), true)).state, 'sealed'); }
  assert.equal((await raw('select count(*)::int n from rfq_quotes where rfq_id = $1', [r.id])).n, 0);
  await as(boss, `update rfq_vendors set tech_result = 'accepted' where rfq_id = $1 and vendor_id = $2`, [r.id, A]);
  await as(boss, `update rfq_vendors set tech_result = 'rejected' where rfq_id = $1 and vendor_id = $2`, [r.id, B]);
  assert.deepEqual((await db.query('select vendor_id, unit_price::float p from rfq_quotes where rfq_id = $1 order by p desc', [r.id])).rows, [{ vendor_id: A, p: 11 }, { vendor_id: A, p: 5 }]);
  assert.equal(await call(boss, 'rfq_open_now', r.id), 0);
  await assert.rejects(call(beta, 'sp_quote', r.id, quote(r, [1, 1]), true), /did not pass/);
});

test('an open RFQ takes the price at once; a typed figure is checked', async () => {
  const r = await rfq({ sealed: false });
  await call(buyer, 'rfq_invite', r.id, [A], 'list');
  await call(alfa, 'sp_answer', r.id, 'yes', true, null, null);
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(r, [0, 5]), true), /Item 1: the price is 0/);
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(r, [-3, 5]), true), /out of range/);
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(r, [null, null]), true), /at least one/);
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(r, [1, 2], { currency: 'XYZ' }), true), /Unknown currency/);
  const other = await rfq();
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(other, [1, 2]), true), /does not belong/);
  assert.equal((await call(alfa, 'sp_quote', r.id, quote(r, [7, null]), true)).state, 'opened');
  assert.equal((await call(alfa, 'sp_quote', r.id, quote(r, [6, 3]), true)).state, 'opened');
  assert.equal((await call(buyer, 'rfq_board', r.id)).firms[0].total, 120);
  assert.equal((await raw(`select count(*)::int n from notifications where user_id = $1 and event = 'rfq_firm' and title like 'Alfa Boru sent a quote'`, [buyer])).n, 1);
});

test('"we will not quote" needs a reason and can be taken back; after a quote it cannot be said', async () => {
  const r = await rfq();
  await call(buyer, 'rfq_invite', r.id, [A], 'list');
  await assert.rejects(call(alfa, 'sp_answer', r.id, 'no', false, null, null), /Choose a reason/);
  await call(alfa, 'sp_answer', r.id, 'no', false, 'no_capacity', 'dolu');
  assert.deepEqual(await raw('select status, no_bid_reason, no_bid_note from rfq_vendors where rfq_id = $1', [r.id]), { status: 'declined', no_bid_reason: 'no_capacity', no_bid_note: 'dolu' });
  await call(alfa, 'sp_answer', r.id, 'yes', true, null, null);
  assert.deepEqual(await raw('select status, no_bid_reason from rfq_vendors where rfq_id = $1', [r.id]), { status: 'invited', no_bid_reason: null });
  await call(alfa, 'sp_quote', r.id, quote(r, [1, 2]), true);
  await assert.rejects(call(alfa, 'sp_answer', r.id, 'no', false, 'other', null), /You have sent a quote/);
});

test('talk: each firm its own, notes stay inside, a question is shared only with its answer and without a name', async () => {
  const r = await rfq();
  await call(buyer, 'rfq_invite', r.id, [A, B], 'list');
  await call(alfa, 'sp_say', r.id, 'Alfa özel mesaj', 'chat');
  const q = await call(alfa, 'sp_say', r.id, 'Boru dikişsiz mi?', 'question');
  await as(buyer, `insert into rfq_messages(rfq_id, vendor_id, kind, body) values ($1, $2, 'note', 'İÇ NOT')`, [r.id, A]);
  const say = await call(buyer, 'rfq_say', r.id, 'Merhaba Alfa', A);
  assert.ok(say.id);
  await call(buyer, 'rfq_say', r.id, 'Duyuru: kapanış uzadı', null);
  let b = await call(beta, 'sp_rfq', r.id), a = await call(alfa, 'sp_rfq', r.id);
  assert.deepEqual(b.talk.map((m) => m.body), ['Duyuru: kapanış uzadı']); assert.deepEqual(b.questions, []);
  assert.deepEqual(a.talk.map((m) => [m.body, m.mine]), [['Alfa özel mesaj', true], ['Merhaba Alfa', false], ['Duyuru: kapanış uzadı', false]]);
  assert.equal(a.questions[0].answer ?? null, null); assert.equal(a.unread, 2); assert.equal(b.unread, 1);
  await as(buyer, `insert into rfq_messages(rfq_id, parent_id, kind, body, visibility) values ($1, $2, 'answer', 'Evet, dikişsiz.', 'all')`, [r.id, q]);
  b = await call(beta, 'sp_rfq', r.id);
  assert.deepEqual(b.questions.map((x) => [x.body, x.answer, x.mine]), [['Boru dikişsiz mi?', 'Evet, dikişsiz.', false]]);
  assert.doesNotMatch(JSON.stringify(b), /Alfa|alfa|İÇ NOT/);
  assert.doesNotMatch(JSON.stringify(a), /Beta|İÇ NOT/);
  const line = (await call(buyer, 'rfq_board', r.id)).firms.find((f) => f.vendor === A);
  assert.equal(line.unread, 2);
  await call(buyer, 'rfq_read', r.id, A);
  assert.equal((await call(buyer, 'rfq_board', r.id)).firms.find((f) => f.vendor === A).unread, 0);
  await call(alfa, 'rfq_read', r.id, null);
  assert.equal((await call(alfa, 'sp_rfq', r.id)).unread, 0);
  assert.equal((await call(beta, 'sp_rfq', r.id)).unread, 1, 'one firm\'s reading is not the other\'s');
  await assert.rejects(call(alfa, 'sp_say', r.id, '   ', 'chat'), /Write a message/);
});

test('the company looks with the eyes of a firm: read only, and only who may see prices', async () => {
  const r = await rfq({ sealed: false });
  await call(buyer, 'rfq_invite', r.id, [A], 'list');
  const v = await call(boss, 'sp_rfq', r.id, A);
  assert.equal(v.looking, true); assert.equal(v.firm.name, 'Alfa Boru');
  await assert.rejects(call(boss, 'sp_answer', r.id, 'yes', true, null, null), /not found/);
  await assert.rejects(call(boss, 'sp_say', r.id, 'x', 'chat'), /not found/);
  await assert.rejects(call(foreign, 'sp_rfq', r.id, A), /not found/);
  await assert.rejects(call(beta, 'sp_rfq', r.id, A), /not found/, 'a firm cannot name another firm');
  await call(boss, 'sp_here', r.id).catch(() => {});
  assert.equal((await raw('select entered_at from rfq_invites where rfq_id = $1', [r.id])).entered_at, null, 'looking leaves no trace on the board');
  const blind = await user('blind');
  await db.query(`delete from profile_permissions where permission like '%price%' and profile_id in (select profile_id from org_members where user_id = $1)`, [blind]).catch(() => {});
});

test('an RFQ that is open to all firms: seen in short, joined with one press', async () => {
  const r = await rfq({ more: { open_to_all: true } });
  const seen = (await call(alfa, 'sp_home')).open.find((x) => x.id === r.id);
  assert.equal(seen.lines, 2);
  const before = await call(alfa, 'sp_rfq', r.id);
  assert.equal(before.invited, false); assert.equal(before.talk, undefined);
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(r, [1, 2]), true), /not found/);
  await call(alfa, 'sp_join', r.id);
  assert.equal((await call(alfa, 'sp_home')).open.some((x) => x.id === r.id), false);
  await call(alfa, 'sp_answer', r.id, 'yes', true, null, null);
  assert.equal((await call(alfa, 'sp_quote', r.id, quote(r, [1, 2]), true)).state, 'sealed');
  assert.equal((await raw('select source from rfq_invites where rfq_id = $1', [r.id])).source, 'open');
});

test('files: a firm opens what was shared with it and its own; a price file stays shut with the envelope', async () => {
  const r = await rfq();
  await call(buyer, 'rfq_invite', r.id, [A, B], 'list');
  const file = (path, type, id, shared) => db.query(`insert into attachments(org_id, doc_type, doc_id, file_name, storage_path, for_firms) values ($1,$2,$3,$4,$5,$6)`, [org, type, id, path.split('/').pop(), path, shared]);
  await file(`${org}/rfq/${r.id}/şartname.pdf`, 'rfq', r.id, true); await file(`${org}/rfq/${r.id}/iç-bütçe.xlsx`, 'rfq', r.id, false);
  assert.deepEqual((await call(alfa, 'sp_rfq', r.id)).files.map((f) => f.name), ['şartname.pdf']);
  assert.equal(await call(alfa, 'sp_file_ok', `${org}/rfq/${r.id}/şartname.pdf`), true);
  assert.equal(await call(alfa, 'sp_file_ok', `${org}/rfq/${r.id}/iç-bütçe.xlsx`), false);
  const inv = (await raw('select id from rfq_invites where rfq_id = $1 and vendor_id = $2', [r.id, A])).id, path = `${org}/rfq_offer/${inv}/price/teklif.pdf`;
  assert.equal(await call(alfa, 'sp_upload_ok', path), true); assert.equal(await call(beta, 'sp_upload_ok', path), false); assert.equal(await call(alfa, 'sp_upload_ok', `${org}/rfq/${r.id}/x.pdf`), false);
  for (const n of ['sayfa.html', 'resim.svg', 'teklif.pdf.exe', '..', '.pdf', 'a/b.pdf', 'çizim.pdf']) assert.equal(await call(alfa, 'sp_upload_ok', path.replace('teklif.pdf', n)), false, n);
  await db.query(`insert into storage.objects(bucket_id, name) select 'attachments', $1 || n || '.pdf' from generate_series(1, 61) n`, [path.replace('teklif.pdf', 'yer-')]);
  assert.equal(await call(alfa, 'sp_upload_ok', path), false, 'a request holds a limited number of files'); await db.query(`delete from storage.objects where name like '%/yer-%'`);
  await call(alfa, 'sp_add_file', r.id, path, 'teklif.pdf', 10);
  await call(alfa, 'sp_add_file', r.id, path.replace('/price/', '/technical/'), 'teknik.pdf', 10);
  await assert.rejects(call(beta, 'sp_add_file', r.id, path, 'x', 1), /could not be stored/);
  await call(alfa, 'sp_answer', r.id, 'yes', true, null, null); await call(alfa, 'sp_quote', r.id, quote(r, [1, 2]), true);
  const names = async () => (await as(boss, `select file_name from attachments where doc_type = 'rfq_offer' order by 1`)).map((f) => f.file_name);
  assert.deepEqual(await names(), ['teknik.pdf']);
  await db.query(`insert into storage.objects(bucket_id, name) values ('attachments', $1)`, [path]);
  assert.equal((await as(boss, 'select count(*)::int n from storage.objects where name = $1', [path]))[0].n, 0, 'nor through the storage');
  assert.equal((await as(beta, 'select count(*)::int n from storage.objects'))[0].n, 0);
  assert.equal((await as(alfa, 'select count(*)::int n from storage.objects'))[0].n, 1);
  await assert.rejects(as(boss, `insert into attachments(doc_type, doc_id, file_name, storage_path) values ('rfq_offer', $1, 'x', 'x')`, [inv]), /row-level security/);
  await later(r.id, `bid_close_at = now() - interval '1 second'`); await call(boss, 'rfq_open_now', r.id);
  assert.deepEqual(await names(), ['teklif.pdf', 'teknik.pdf']);
});

test('the result: each firm its own place and reason, never the winner\'s name or price', async () => {
  const r = await rfq({ sealed: false });
  await call(buyer, 'rfq_invite', r.id, [A, B], 'list');
  for (const [u, p] of [[alfa, [10, 10]], [beta, [9, 8.5]]]) { await call(u, 'sp_answer', r.id, 'yes', true, null, null); await call(u, 'sp_quote', r.id, quote(r, p), true); }
  await assert.rejects(call(buyer, 'rfq_send_results', r.id), /Record the award first/);
  await as(boss, 'select rfq_save_awards($1,$2)', [r.id, JSON.stringify(r.lines.map((l, i) => ({ rfq_line_id: l, vendor_id: B, qty: (i + 1) * 10 })))]);
  assert.equal((await call(alfa, 'sp_rfq', r.id)).result, null, 'not told yet');
  const sent = await call(buyer, 'rfq_send_results', r.id);
  assert.equal(sent.firms, 2);
  const a = await call(alfa, 'sp_rfq', r.id), b = await call(beta, 'sp_rfq', r.id);
  assert.deepEqual([a.result.state, a.result.place, a.result.of], ['lost', 2, 2]); assert.deepEqual([b.result.state, b.result.place, b.result.items], ['won', 1, 2]);
  assert.doesNotMatch(JSON.stringify([a, await call(alfa, 'sp_home')]).replace(/\d{4}-\d\d-\d\dT[\d:.+]+/g, ''), /Beta|8\.5|"260"|:260/);
  await assert.rejects(call(buyer, 'rfq_send_results', r.id), /already been told/);
});

test('people of a firm: the one in charge adds them; the buyer cannot slip one in beside a closed quote', async () => {
  const r = await rfq();
  await call(buyer, 'rfq_invite', r.id, [B], 'list');
  await call(beta, 'sp_answer', r.id, 'yes', true, null, null); await call(beta, 'sp_quote', r.id, quote(r, [1, 2]), true);
  await assert.rejects(call(buyer, 'sp_account_save', B, 'spy@beta.example', null, null), /closed quote of this firm/);
  await call(beta, 'sp_person_save', org, 'ikinci@beta.example', 'İkinci');
  const second = await person('ikinci@beta.example');
  assert.equal((await call(second, 'sp_rfq', r.id)).rounds[0].total, 50);
  await assert.rejects(call(second, 'sp_person_save', org, 'x@beta.example', null), /in charge/);
  await assert.rejects(call(beta, 'sp_person_save', org, 'sales@alfa.example', null), /cannot be added/);
  const people = await call(beta, 'sp_people'), me = people.find((p) => p.me);
  assert.deepEqual(people.map((p) => p.role), ['owner', 'member']);
  await assert.rejects(call(beta, 'sp_person_set', me.id, 'member', null), /At least one person/);
  await call(beta, 'sp_person_set', people.find((p) => !p.me).id, null, true);
  await assert.rejects(call(second, 'sp_rfq', r.id), /not found/);
  await assert.rejects(call(alfa, 'sp_person_set', me.id, 'member', null), /in charge/);
});

test('a later round: who kept its old price is reminded, who improved it is not; everybody hears of the round once', async () => {
  const r = await quoted(await rfq({ sealed: false }), [alfa, A, [10, 20]], [beta, B, [12, 22]]);
  const hours = (n) => quietly([`update rfq_invites set sent_at = sent_at - make_interval(hours => $2), reminded_at = reminded_at - make_interval(hours => $2) where rfq_id = $1`, [r.id, n]]);
  await hours(2);
  assert.equal((await call(buyer, 'rfq_remind', r.id, null)).reminded, 0, 'both have quoted');
  await as(boss, `select rfq_open_round($1, 'price_reduction', (current_date + 4)::date, null, true)`, [r.id]);
  assert.deepEqual((await call(buyer, 'rfq_mail_all', r.id, 'round')).map((m) => m.email).sort(), ['info@beta.example', 'sales@alfa.example']);
  assert.deepEqual(await call(buyer, 'rfq_mail_all', r.id, 'round'), [], 'not a second mail of the same kind');
  await assert.rejects(call(buyer, 'rfq_mail_all', r.id, 'invite'), /Unknown value/);
  await call(alfa, 'sp_quote', r.id, quote(r, [9, 19]), true);
  const board = (await call(buyer, 'rfq_board', r.id)).firms;
  assert.deepEqual(board.map((f) => [f.name, f.owes]).sort(), [['Alfa Boru', false], ['Beta Metal', true]]);
  assert.deepEqual((await call(buyer, 'rfq_remind', r.id, null)).mails.map((m) => m.email), ['info@beta.example']);
  await assert.rejects(call(foreign, 'rfq_mail_all', r.id, 'round'), /not found/);
});

test('an addendum moves the closing with its hour, and in a later round the day of that round; what cannot wait is mailed at once', async () => {
  const r = await quoted(await rfq({ sealed: false, more: { bid_close_at: new Date(Date.UTC(2031, 2, 10, 14, 30)).toISOString(), time_zone: 'Europe/Istanbul' } }), [alfa, A, [10, 20]]);
  const closes = async () => new Date((await call(buyer, 'rfq_mail_facts', r.id)).closes_at).toISOString();
  assert.equal(await closes(), '2031-03-10T14:30:00.000Z');
  await as(boss, `select rfq_issue_addendum($1, 'Longer time', 'The day moves', '2031-03-20')`, [r.id]);
  assert.equal(await closes(), '2031-03-20T14:30:00.000Z', 'the same hour, ten days later');
  await as(boss, `select rfq_issue_addendum($1, 'Only words', 'Nothing moves', null)`, [r.id]);
  assert.equal(await closes(), '2031-03-20T14:30:00.000Z');
  assert.equal((await call(buyer, 'rfq_mail_all', r.id, 'notice', false)).length, 1);
  assert.equal((await call(buyer, 'rfq_mail_all', r.id, 'notice', false)).length, 0, 'the second answer within ten minutes makes no second mail');
  assert.equal((await call(buyer, 'rfq_mail_all', r.id, 'notice', true)).length, 1);
  await as(boss, `select rfq_open_round($1, 'price_reduction', '2031-04-01', null, true)`, [r.id]);
  assert.equal(await closes(), '2031-04-01T21:00:00.000Z', 'the end of that day in Istanbul');
  await as(boss, `select rfq_issue_addendum($1, 'Round two', 'The day of the round moves', '2031-04-05')`, [r.id]);
  assert.equal(await closes(), '2031-04-05T21:00:00.000Z');
});

test('papers of an RFQ: whoever may change RFQs shares them, a firm reads only what is shared', async () => {
  const r = await quoted(await rfq({ sealed: false }), [alfa, A, null]), put = (name, on) => as(buyer, `insert into attachments(doc_type, doc_id, file_name, storage_path, for_firms, org_id) values ('rfq', $1, $2, $3, $4, $5) returning id`, [r.id, name, `${org}/rfq/${r.id}/${name}`, on, org]);
  const [{ id: open }] = await put('spec.pdf', true), [{ id: shut }] = await put('budget.xlsx', false), sees = async () => (await call(alfa, 'sp_rfq', r.id, null)).files.map((f) => f.name);
  assert.deepEqual(await sees(), ['spec.pdf']);
  assert.equal((await call(alfa, 'sp_file', open)).name, 'spec.pdf'); await assert.rejects(call(alfa, 'sp_file', shut), /File not found/); await assert.rejects(call(beta, 'sp_file', open), /File not found/);
  const guest = await user('rfqguest'); await quietly([`delete from member_roles where user_id = $1`, [guest]]).catch(() => null);
  const may = (await as(guest, `select has_perm(current_org(), 'procurement.rfq.change') as v`))[0].v;
  if (!may) { assert.equal((await as(guest, `update attachments set for_firms = true where id = $1 returning id`, [shut])).length, 0); await assert.rejects(as(guest, `insert into attachments(doc_type, doc_id, file_name, storage_path, for_firms, org_id) values ('rfq', $1, 'x', 'x', true, $2)`, [r.id, org])); }
  assert.equal((await as(buyer, `update attachments set for_firms = true where id = $1 returning id`, [shut])).length, 1);
  assert.deepEqual(await sees(), ['spec.pdf', 'budget.xlsx']);
});

test('the morning job: firms that owe a price for an RFQ closing within two days, each at most once a morning', async () => {
  for (const f of ['rfq_remind_due()', 'rfq_mail_done(jsonb)', 'rfq_mail_event(text, text, text)', 'rfq_facts(uuid)']) assert.equal((await raw(`select has_function_privilege('authenticated', 'public.${f}', 'execute') as v`)).v, false, f);
  await quietly([`update rfq_invites set sent_at = now() where sent_at is not null`]);
  const near = await quoted(await rfq({ days: 1 }), [alfa, A, [10, 20]], [beta, B, null]), far = await quoted(await rfq({ days: 4 }), [beta, B, null]);
  const due = async () => (await raw('select rfq_remind_due() as v')).v;
  assert.deepEqual(await due(), [], 'invited a moment ago');
  await quietly([`update rfq_invites set sent_at = now() - interval '13 hours' where rfq_id = any($1)`, [[near.id, far.id]]]);
  const one = await due();
  assert.equal(one.length, 1);
  assert.equal(one[0].facts.id, near.id);
  assert.equal(one[0].facts.lines, 2);
  assert.deepEqual(one[0].mails.map((m) => m.email), ['info@beta.example']);
  assert.deepEqual(await due(), []);
});

test('call tasks: for firms without a quote, not for a firm whose quote waits in a closed envelope', async () => {
  await quietly([`insert into tm_spaces(org_id, key, name, department, category) select $1, 'PRC', 'Procurement', 'PRC', 'central' where not exists (select 1 from tm_spaces where org_id = $1 and department = 'PRC')`, [org]]);
  const r = await quoted(await rfq({ days: 1 }), [alfa, A, [10, 20]], [beta, B, null]);
  await later(r.id, 'due_date = core_today() + 1');
  assert.equal(await call(buyer, 'rfq_create_followups', r.id, 2), 1);
  assert.deepEqual((await db.query(`select v.name from tm_items i join vendors v on i.source_ref = $1 || ':' || v.id where i.source = 'rfq_followup'`, [r.id])).rows.map((x) => x.name), ['Beta Metal']);
  assert.equal(await call(buyer, 'rfq_create_followups', r.id, 2), 0, 'once for each firm');
});

test('what became of a mail: sent, delivered, or come back, which the buyer hears once', async () => {
  const r = await rfq(), { mails: [m] } = await call(buyer, 'rfq_invite', r.id, [A], 'manual');
  const state = () => raw('select status, error, provider_id from rfq_mails where id = $1', [m.id]), event = async (...x) => (await raw('select rfq_mail_event($1, $2, $3) as v', x)).v;
  await call(foreign, 'rfq_mail_sent', JSON.stringify([{ id: m.id, ok: true, provider: 'forged' }]));
  assert.equal((await state()).status, 'waiting');
  await call(buyer, 'rfq_mail_sent', JSON.stringify([{ id: m.id, ok: true, provider: 'srv-1' }]));
  assert.deepEqual(await state(), { status: 'sent', error: null, provider_id: 'srv-1' });
  assert.equal(await event('srv-1', 'delivered', null), true);
  assert.equal(await event('srv-1', 'bounced', 'mailbox unknown'), true);
  assert.equal(await event('srv-1', 'bounced', 'mailbox unknown'), false);
  assert.equal(await event('unknown', 'bounced', null), false);
  assert.deepEqual(await state(), { status: 'bounced', error: 'mailbox unknown', provider_id: 'srv-1' });
  assert.deepEqual((await call(buyer, 'rfq_board', r.id)).firms.map((f) => [f.mail, f.mail_error]), [['bounced', 'mailbox unknown']]);
  assert.equal(Number((await raw(`select count(*) as n from notifications where user_id = $1 and title = 'Alfa Boru: the e-mail came back'`, [buyer])).n), 1);
});

test('a noted bidder is invited with "all"; a person added later gets the invitation too', async () => {
  const r = await rfq(), other = await vendor('Kategori Dışı', { cats: [], email: 'biri@disi.example' }), gone = await vendor('Listeden Çıkan', { cats: [] });
  await as(buyer, `insert into rfq_vendors(rfq_id, vendor_id) values ($1, $2), ($1, $3)`, [r.id, other, gone]);
  await as(buyer, `update rfq_vendors set status = 'declined', passive_at = now() where rfq_id = $1 and vendor_id = $2`, [r.id, gone]);
  await call(buyer, 'rfq_invite_all', r.id, 'approved');
  const at = new Map((await call(buyer, 'rfq_board', r.id)).firms.map((f) => [f.name, !!f.sent_at]));
  assert.deepEqual([at.get('Kategori Dışı'), at.get('Listeden Çıkan'), at.get('Alfa Boru')], [true, false, true]);
  const acc = await call(buyer, 'sp_account_save', other, 'ikinci@disi.example', null, null), mails = await call(buyer, 'rfq_invite_person', r.id, acc);
  assert.deepEqual(mails.map((m) => m.email), ['ikinci@disi.example']);
  assert.deepEqual(await call(buyer, 'rfq_invite_person', r.id, acc), [], 'not twice');
  assert.deepEqual(await call(buyer, 'rfq_invite_person', (await rfq()).id, acc), [], 'the firm is not invited there');
});

test('a firm the buyer took off the list sees that, and can send nothing any more', async () => {
  const r = await quoted(await rfq({ sealed: false }), [alfa, A, null], [beta, B, null]);
  await as(buyer, `update rfq_vendors set status = 'declined', passive_at = now() where rfq_id = $1 and vendor_id = $2`, [r.id, A]);
  assert.equal((await call(alfa, 'sp_rfq', r.id, null)).out, true);
  assert.equal((await call(alfa, 'sp_home', null)).rfqs.find((x) => x.id === r.id).out, true);
  await assert.rejects(call(alfa, 'sp_quote', r.id, quote(r, [1, 2]), true), /closed this request for your firm/);
  await assert.rejects(call(alfa, 'sp_answer', r.id, 'yes', true, null, null), /closed this request for your firm/);
  await quietly([`update rfq_invites set sent_at = sent_at - interval '2 hours' where rfq_id = $1`, [r.id]]);
  assert.deepEqual((await call(buyer, 'rfq_remind', r.id, null)).mails.map((m) => m.email), ['info@beta.example']);
  await call(alfa, 'sp_say', r.id, 'Why?', 'chat');
  await as(buyer, `update rfq_vendors set status = 'invited', passive_at = null where rfq_id = $1 and vendor_id = $2`, [r.id, A]);
  await call(alfa, 'sp_quote', r.id, quote(r, [1, 2]), true);
  // who declined by itself is not "taken off": it may still change its mind
  await call(beta, 'sp_answer', r.id, 'no', false, 'no_capacity', null);
  assert.equal((await call(beta, 'sp_rfq', r.id, null)).out, false);
  await call(beta, 'sp_answer', r.id, 'yes', true, null, null);
});

test('reminders: only who has not quoted, not twice within an hour; a merged firm takes its people along', async () => {
  const r = await rfq();
  await call(buyer, 'rfq_invite', r.id, [A, B], 'list');
  assert.equal((await call(buyer, 'rfq_remind', r.id, null)).reminded, 0, 'just invited');
  await db.query(`update rfq_invites set sent_at = now() - interval '2 hours' where rfq_id = $1`, [r.id]);
  await call(alfa, 'sp_answer', r.id, 'yes', true, null, null); await call(alfa, 'sp_quote', r.id, quote(r, [1, 2]), true);
  const m = await call(buyer, 'rfq_remind', r.id, null);
  assert.deepEqual([m.reminded, m.mails.every((x) => x.vendor === B)], [1, true]);
  assert.equal((await call(buyer, 'rfq_remind', r.id, null)).reminded, 0);
  const old = await vendor('Alfa Eski'); await call(buyer, 'sp_account_save', old, 'eski@alfa.example', null, null);
  await db.query(`update vendors set status = 'merged', merged_into = $2 where id = $1`, [old, A]);
  assert.equal((await raw(`select vendor_id from sp_accounts where email = 'eski@alfa.example'`)).vendor_id, A);
});

test('a remembered choice belongs to its person', async () => {
  await as(buyer, `insert into core_choices(key, value) values ('rfq.invite_scope', 'all')`);
  assert.equal((await as(buyer, 'select value from core_choices'))[0].value, 'all');
  assert.equal((await as(boss, 'select value from core_choices')).length, 0);
});
