// 0190: the auction of an RFQ. The kinds, what each firm sees, the clock, and a result that binds.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { kit } from './rfq-kit.mjs';

const { db, raw, as, call, person, quietly, boss, buyer, colleague, foreign, org, vendor, rfq, quoted } = await kit();
// The boss may start an auction, the buyer has to ask.
const firms = {};
for (const k of ['Alfa', 'Beta', 'Gama', 'Delta']) {
  const mail = `${k.toLowerCase()}@firm.example`, v = await vendor(`${k} Vana`);
  await call(buyer, 'sp_account_save', v, mail, k, null);
  firms[k] = { v, u: await person(mail) };
}
const { Alfa, Beta, Gama, Delta } = firms, all = [Alfa, Beta, Gama];
const tenders = (...list) => list.map(([f, prices, more]) => [f.u, f.v, prices, more]);
/** Two lines: 10 and 20 pieces. The prices below make 30,000 / 31,000 / 32,000 for Alfa, Beta and Gama. */
const PRICES = [[Alfa, [1000, 1000]], [Beta, [1100, 1000]], [Gama, [1200, 1000]]];
/** An RFQ with quotes, and its auction on the calendar and accepted by all firms. */
async function auction(plan = {}, { prices = PRICES, accept = true, begin = true, lines = 2 } = {}) {
  const r = await quoted(await rfq({ sealed: false, lines }), ...tenders(...prices));
  const id = await call(boss, 'rfq_auction_save', r.id, JSON.stringify({ manager: buyer, starts_at: new Date(Date.now() + 60e3).toISOString(), ...(typeof plan === 'function' ? plan(r) : plan) }));
  await call(boss, 'rfq_auction_ask', id);
  if (accept) for (const [f] of prices) await call(f.u, 'sp_auction_accept', id, true);
  if (begin) { await pass(id, 60); await call(buyer, 'rfq_auction_tick', id); }
  return { r, id, items: (await db.query('select id from rfq_auction_items where auction_id = $1 order by no', [id])).rows.map((x) => x.id) };
}
/** Time passes for one auction. */
const pass = (id, s) => quietly([`update rfq_auctions set starts_at = starts_at - $2 * interval '1 second', ends_at = ends_at - $2 * interval '1 second', paused_at = paused_at - $2 * interval '1 second' where id = $1`, [id, s]], [`update rfq_bids set at = at - $2 * interval '1 second' where auction_id = $1`, [id, s]]);
const bid = (f, item, amount, more = {}) => call(f.u, 'sp_bid', item, amount, more.units ? JSON.stringify(more.units) : null, more.sure ?? false, more.saw ?? null);
const see = async (f, a, i = 0) => (await call(f.u, 'sp_auction', a.r.id)).items[i];
const act = (a, what, p = {}, u = buyer) => call(u, 'rfq_auction_act', a.id, what, JSON.stringify(p));
const board = (a, u = buyer) => call(u, 'rfq_auction_board', a.id);
const finish = async (a, s = 1900) => { await pass(a.id, s); return call(buyer, 'rfq_auction_tick', a.id); };
const wonBy = (r) => as(buyer, 'select * from rfq_auction_won($1)', [r]);
const winner = async (a, i = 0) => raw('select winner_id as v, win_score::float as p from rfq_auction_items where id = $1', [a.items[i]]);

test('the buyer prepares, somebody with the right lets it start; only then the firms hear of it', async () => {
  const r = await quoted(await rfq({ sealed: false }), ...tenders(...PRICES));
  await assert.rejects(call(foreign, 'rfq_auction_save', r.id, '{}'), /not found/);
  const id = await call(buyer, 'rfq_auction_save', r.id, '{}');
  const plan = await raw('select * from rfq_auctions where id = $1', [id]);
  assert.deepEqual([plan.kind, plan.level, plan.duration_s, plan.ext_window_s, plan.ext_s, plan.ext_max, Number(plan.step), plan.manager, plan.status], ['english_rank', 2, 1800, 120, 180, 5, 1, buyer, 'draft']);
  assert.match(plan.number, /-A1$/);
  assert.equal((await raw('select count(*)::int n from rfq_auction_firms where auction_id = $1', [id])).n, 3);
  await assert.rejects(call(buyer, 'rfq_auction_ask', id), /Enter when the auction starts/);
  await call(buyer, 'rfq_auction_save', r.id, JSON.stringify({ starts_at: new Date(Date.now() + 3600e3).toISOString() }));
  assert.equal((await call(buyer, 'rfq_auction_ask', id)).state, 'waiting');
  assert.equal(await call(Alfa.u, 'sp_auction', r.id), null);
  assert.equal((await raw(`select count(*)::int n from notifications where user_id = $1 and event = 'rfq_auction' and title like '%waits for your permission%'`, [boss])).n, 1);
  await assert.rejects(call(buyer, 'rfq_auction_approve', id, true, null), /not authori/i);
  const said = await call(boss, 'rfq_auction_approve', id, true, null);
  assert.equal(said.state, 'scheduled'); assert.equal(said.mails.length, 3);
  const a = await call(Alfa.u, 'sp_auction', r.id);
  assert.deepEqual([a.phase, a.items[0].last, a.manager], ['soon', 30000, 'buyer']);
  assert.equal((await call(Alfa.u, 'sp_home')).rfqs.find((x) => x.id === r.id).auction.phase, 'soon');
  assert.equal(await call(Delta.u, 'sp_auction', r.id).catch((e) => e.message), 'This request for quotation was not found');
  assert.deepEqual(await bid(Alfa, a.items[0].id, 29000), { state: 'no', why: 'soon' });
  await call(Alfa.u, 'sp_auction_accept', id, true);
  await call(buyer, 'rfq_auction_save', r.id, JSON.stringify({ step: 2 }));
  assert.deepEqual(await raw('select status, approved_at, (select count(*)::int from rfq_auction_firms f where f.auction_id = a.id and f.accepted_at is not null) as n from rfq_auctions a where id = $1', [id]), { status: 'draft', approved_at: null, n: 0 }, 'changed rules are approved and accepted again');
});

test('English, own place only: step, large drop, equal prices, and nothing about the others', async () => {
  const a = await auction(), [item] = a.items;
  assert.deepEqual([(await see(Alfa, a)).place, (await see(Beta, a)).place, (await see(Gama, a)).place], [1, 2, 3], 'everybody starts with the RFQ price');
  assert.deepEqual(await bid(Beta, item, 30900), { state: 'no', why: 'high', max: 30690 });
  assert.deepEqual(await bid(Beta, item, 20000), { state: 'ask', from: 31000, to: 20000, pct: 35.5 });
  assert.equal((await bid(Beta, item, 29000)).state, 'ok');
  assert.equal((await bid(Gama, item, 29000)).state, 'ok', 'an equal price is taken');
  const [x, y, z] = [await see(Alfa, a), await see(Beta, a), await see(Gama, a)];
  assert.deepEqual([x.place, y.place, z.place], [3, 1, 2], 'of equal prices the earlier one leads');
  for (const s of [x, y, z]) for (const k of ['best', 'firms', 'gap', 'first', 'all', 'history', 'target_met']) assert.equal(s[k], undefined, k);
  assert.doesNotMatch(JSON.stringify(await call(Alfa.u, 'sp_auction', a.r.id)), /29000|Beta|Gama|31000|32000/);
  const units = (await raw('select units from rfq_bids where item_id = $1 and vendor_id = $2 order by id desc limit 1', [item, Beta.v])).units;
  assert.equal(Number(units[a.r.lines[0]]) * 10 + Number(units[a.r.lines[1]]) * 20, 29000, 'unit prices make up the total');
  assert.equal((await bid(Beta, item, null, { units: { [a.r.lines[0]]: 900, [a.r.lines[1]]: 950 } })).amount, 28000);
  assert.deepEqual(await bid(Beta, item, null, { units: { [a.r.lines[0]]: 900 } }), { state: 'no', why: 'line', line: a.r.lines[1], no: 2 });
  await assert.rejects(db.query('update rfq_bids set amount = 1 where item_id = $1', [item]), /cannot be changed/);
  await assert.rejects(db.query('delete from rfq_bids where item_id = $1', [item]), /cannot be changed/);
  for (const t of ['rfq_bids', 'rfq_auction_items', 'rfq_auction_firms', 'rfq_auction_proxies', 'rfq_auction_log']) for (const u of [buyer, boss, Alfa.u]) await assert.rejects(as(u, `select * from ${t}`), /permission denied/);
  assert.equal((await as(Alfa.u, 'select * from rfq_auctions')).length, 0);
});

test('the manager changes what the firms see while it runs; each level shows its own share and no more', async () => {
  const a = await auction({ level: 0 }), [item] = a.items; // Alfa 30,000 · Beta 31,000 · Gama 32,000
  const KEYS = ['lead', 'place', 'firms', 'gap', 'best', 'all'], got = [];
  for (let lv = 0; lv <= 7; lv++) { await act(a, 'level', { level: lv }); const s = await see(Gama, a); got.push(KEYS.filter((k) => s[k] !== undefined).join(' ')); }
  assert.deepEqual(got, ['', 'lead', 'lead place', 'lead place firms', 'lead place gap', 'lead best', 'lead place best', 'lead place firms best all']);
  await act(a, 'level', { level: 4 }); assert.equal((await see(Gama, a)).gap, 1000);
  await act(a, 'level', { level: 7 });
  const s = await see(Gama, a);
  assert.deepEqual(s.all, [{ amount: 30000, mine: false }, { amount: 31000, mine: false }, { amount: 32000, mine: true }]);
  assert.equal(s.first, 29999.99); assert.equal((await bid(Gama, item, 29999.99)).state, 'ok'); assert.equal((await see(Gama, a)).place, 1);
  assert.doesNotMatch(JSON.stringify(await call(Gama.u, 'sp_auction', a.r.id)), /Alfa|Beta|vendor/);
  await assert.rejects(act(a, 'level', { level: 5 }, Alfa.u), /not found/);
  await assert.rejects(act(a, 'level', { level: 5 }, colleague), /Only the manager/);
  assert.equal((await raw(`select count(*)::int n from rfq_auction_log where auction_id = $1 and what = 'level'`, [a.id])).n, 9);
});

test('a bid in the last two minutes adds three, five times at most; then the end, the quote round and a result that binds', async () => {
  const a = await auction(), [item] = a.items, end = async () => (await raw(`select extract(epoch from ends_at - now())::int s, ext_count c from rfq_auctions where id = $1`, [a.id]));
  await pass(a.id, 1600); await bid(Beta, item, 29000); assert.equal((await end()).c, 0);
  await pass(a.id, 100); await bid(Beta, item, 28000); assert.deepEqual([(await end()).c, Math.round((await end()).s / 10)], [1, 28]);
  for (let i = 2; i <= 7; i++) { await pass(a.id, Math.max((await end()).s - 60, 0)); assert.equal((await bid(Beta, item, 28000 - i * 500)).state, 'ok'); }
  assert.equal((await end()).c, 5);
  await pass(a.id, (await end()).s + 1);
  assert.deepEqual(await bid(Alfa, item, 20000, { sure: true }), { state: 'no', why: 'closing' });
  assert.equal(await call(Alfa.u, 'rfq_auction_tick', a.id), 'live', 'a bid in flight still has its chance');
  await pass(a.id, 3); assert.equal(await call(Alfa.u, 'rfq_auction_tick', a.id), 'ended');
  assert.deepEqual(await winner(a), { v: Beta.v, p: 24500 });
  const round = await raw('select * from rfq_rounds where rfq_id = $1 order by round_no desc limit 1', [a.r.id]);
  assert.equal(round.reason_code, 'auction'); assert.match(round.note, /-A1$/);
  assert.deepEqual((await db.query('select vendor_id v, quote_total::float t from rfq_vendors where rfq_id = $1 order by 2', [a.r.id])).rows, [{ v: Beta.v, t: 24500 }, { v: Alfa.v, t: 30000 }, { v: Gama.v, t: 32000 }]);
  assert.equal((await see(Beta, a)).won, true); assert.equal((await see(Alfa, a)).won, false);

  const award = (v, u = buyer) => as(u, 'select rfq_save_awards($1,$2)', [a.r.id, JSON.stringify(a.r.lines.map((l, i) => ({ rfq_line_id: l, vendor_id: v, qty: (i + 1) * 10 })))]);
  await assert.rejects(award(Alfa.v), /won by another firm/);
  await assert.rejects(call(boss, 'rfq_open_round', a.r.id, 'price_reduction', null, null, true), /decides the price/);
  await assert.rejects(as(boss, 'update rfq_quotes set unit_price = 1 where rfq_id = $1', [a.r.id]), /cannot be typed over/);
  await assert.rejects(as(boss, `update rfq set status = 'cancelled', cancel_reason = 'x' where id = $1`, [a.r.id]), /is binding/);
  await assert.rejects(call(Alfa.u, 'sp_quote', a.r.id, JSON.stringify({ lines: [{ id: a.r.lines[0], price: 1 }] }), true), /auction/i);
  await assert.rejects(call(buyer, 'rfq_auction_save', a.r.id, '{}'), /approved give-up/);
  await assert.rejects(call(buyer, 'rfq_auction_give_up', a.id, 'kısa', null), /at least 10 letters/);
  assert.equal((await call(buyer, 'rfq_auction_give_up', a.id, 'Kazanan firma teslim süresini tutamıyor', null)).state, 'asked');
  await assert.rejects(award(Alfa.v), /won by another firm/, 'asking is not enough');
  assert.equal((await call(boss, 'rfq_auction_give_up', a.id, 'Uygun', false)).state, 'stands');
  await call(buyer, 'rfq_auction_give_up', a.id, 'Kazanan firma teslim süresini tutamıyor', null);
  const gone = await call(boss, 'rfq_auction_give_up', a.id, null, true); assert.equal(gone.state, 'given_up'); assert.equal(new Set(gone.mails.map((m) => m.firm)).size, 1, 'only the winner gets a mail about it');
  await award(Alfa.v);
});

test('leader to beat: a price that does not beat the best one is refused', async () => {
  const a = await auction({ kind: 'english_beat' }), [item] = a.items;
  assert.equal((await see(Gama, a)).best, 30000);
  assert.deepEqual(await bid(Gama, item, 29900), { state: 'no', why: 'lead', max: 29700 });
  await act(a, 'level', { level: 2 });
  assert.deepEqual(await bid(Gama, item, 29900), { state: 'no', why: 'lead' }, 'without the best price on the screen the limit is not told either');
  assert.equal((await see(Gama, a)).max, undefined);
  assert.equal((await bid(Gama, item, 29700)).state, 'ok');
  assert.equal((await bid(Gama, item, 29402)).state, 'ok', 'the leader goes on by its own step');
});

test('traffic light: green, yellow within three percent, red beyond', async () => {
  const a = await auction({ kind: 'traffic_light' }, { prices: [[Alfa, [1000, 1000]], [Beta, [1020, 1020]], [Gama, [1200, 1000]]] });
  const s = [await see(Alfa, a), await see(Beta, a), await see(Gama, a)];
  assert.deepEqual(s.map((x) => x.light), ['green', 'yellow', 'red']);
  assert.equal(s[2].place, undefined); assert.equal(s[2].best, undefined);
});

test('another currency and a weight: everybody reads the best price in its own money', async () => {
  await quietly([`insert into exchange_rates(org_id, currency, rate_date, rate_try) values ($1, 'EUR', current_date, 50) on conflict do nothing`, [org]], [`update exchange_rates set rate_try = 50 where currency = 'EUR'`], [`insert into currencies(org_id, code, name) select $1, 'EUR', 'Euro' where not exists (select 1 from currencies where code = 'EUR')`, [org]]);
  const a = await auction({ level: 6, firms: [{ vendor: Alfa.v }, { vendor: Beta.v }, { vendor: Gama.v, weight: 1.1 }] }, { prices: [[Alfa, [1000, 1000]], [Beta, [20, 21], { currency: 'EUR' }], [Gama, [900, 900]]] });
  const [x, y, z] = [await see(Alfa, a), await see(Beta, a), await see(Gama, a)];
  assert.deepEqual([x.place, y.place, z.place], [2, 3, 1]); // 30,000 · 620 EUR = 31,000 · 27,000 x 1.1 = 29,700
  assert.deepEqual([x.best, y.best, z.best], [29700, 594, 27000]);
  assert.equal((await call(Gama.u, 'sp_auction', a.r.id)).weight, 1.1);
  await quietly([`update exchange_rates set rate_try = 99 where currency = 'EUR'`]);
  assert.equal((await bid(Beta, a.items[0], 590)).state, 'ok'); assert.equal((await see(Beta, a)).place, 1, 'the rate of the start holds');
  await finish(a);
  assert.deepEqual(await raw('select quote_total::float t, currency from rfq_vendors where rfq_id = $1 and vendor_id = $2', [a.r.id, Beta.v]), { t: 590, currency: 'EUR' });
  await quietly([`update exchange_rates set rate_try = 50 where currency = 'EUR'`]);
});

test('automatic bids: down to the own limit, just below the next one, and nobody learns the limit', async () => {
  const a = await auction(), [item] = a.items, auto = (f, v) => call(f.u, 'sp_auto', item, v);
  assert.deepEqual(await auto(Gama, 31900), { state: 'no', why: 'high', max: 31680 });
  await auto(Gama, 25000);
  assert.deepEqual([(await see(Gama, a)).place, (await see(Gama, a)).last, (await see(Gama, a)).auto], [1, 29700, 25000], 'takes the lead with the smallest step');
  await bid(Alfa, item, 29000); assert.equal((await see(Gama, a)).last, 28710);
  assert.equal((await see(Alfa, a)).place, 2);
  await auto(Beta, 26000); // two limits meet: Beta stops at 26,000, Gama stays one step below
  assert.deepEqual([(await see(Beta, a)).last, (await see(Gama, a)).last, (await see(Gama, a)).place], [26000, 25740, 1]);
  const b = await board(a);
  assert.doesNotMatch(JSON.stringify(b), /auto"|25000|"lowest/); assert.doesNotMatch(JSON.stringify(await call(boss, 'sp_auction', a.r.id, Gama.v)), /25000/);
  await bid(Alfa, item, 24000); assert.deepEqual([(await see(Alfa, a)).place, (await see(Gama, a)).last], [1, 25740], 'below the limit it stays silent');
  await auto(Gama, null); assert.equal((await see(Gama, a)).auto, undefined);
  await finish(a);
  assert.ok((await board(a)).bids.some((x) => x.by === 'auto'), 'the report tells which bids came from the system');

  const c = await auction(), [i2] = c.items; // equal limits: the earlier one keeps the lead
  await call(Alfa.u, 'sp_auto', i2, 27000); await call(Beta.u, 'sp_auto', i2, 27000);
  assert.deepEqual([(await see(Alfa, c)).place, (await see(Alfa, c)).last, (await see(Beta, c)).place, (await see(Beta, c)).last], [1, 27000, 2, 27000]);
});

test('Dutch: the price rises by the clock, the first "yes" wins at the price it saw', async () => {
  const plan = { kind: 'dutch', interval_s: 30, items: [{ start: 24000, step: 500, limit: 26000 }] };
  const a = await auction(plan), [item] = a.items;
  assert.deepEqual([(await see(Alfa, a)).price, (await see(Alfa, a)).step], [24000, 0]);
  await pass(a.id, 62); assert.equal((await see(Beta, a)).price, 25000);
  assert.deepEqual(await bid(Gama, item, null, { saw: 24000 }), { state: 'no', why: 'price', price: 25000 }, 'too old');
  const ok = await bid(Beta, item, null, { saw: 24500 }); // it changed two seconds ago
  assert.deepEqual([ok.state, ok.amount], ['ok', 24500]);
  assert.deepEqual(await bid(Gama, item, null, { saw: 25000 }), { state: 'no', why: 'ended' });
  assert.deepEqual(await winner(a), { v: Beta.v, p: 24500 });
  assert.equal((await see(Beta, a)).won, true); assert.equal((await see(Gama, a)).won, false);
  assert.doesNotMatch(JSON.stringify(await call(Gama.u, 'sp_auction', a.r.id)), /Beta/);
  assert.deepEqual((await db.query('select vendor_id v, quote_total::float t from rfq_vendors where rfq_id = $1 order by 2', [a.r.id])).rows[0], { v: Beta.v, t: 24500 });

  const b = await auction(plan); await pass(b.id, 149); assert.equal((await see(Alfa, b)).price, 26000); // the last price has its time too
  await pass(b.id, 2); assert.equal((await call(Alfa.u, 'sp_auction', b.r.id)).phase, 'closing');
  assert.equal(await call(Alfa.u, 'rfq_auction_tick', b.id), 'ended');
  assert.deepEqual(await winner(b), { v: null, p: null });
  await as(boss, 'select rfq_save_awards($1,$2)', [b.r.id, JSON.stringify([{ rfq_line_id: b.r.lines[0], vendor_id: Gama.v, qty: 10 }])]); // nobody won: the RFQ goes on freely
});

test('Japanese: who does not confirm is out, the last one wins at the price of the round', async () => {
  const plan = { kind: 'japanese', interval_s: 30, items: [{ start: 29000, step: 1000 }] };
  const a = await auction(plan), [item] = a.items;
  for (const f of all) assert.equal((await bid(f, item, null, { saw: 1 })).state, 'ok');
  assert.equal((await bid(Alfa, item, null, { saw: 1 })).again, true);
  assert.equal((await see(Alfa, a)).inside, undefined, 'the number of firms is hidden');
  await pass(a.id, 30); assert.deepEqual([(await see(Alfa, a)).price, (await see(Alfa, a)).step], [28000, 2]);
  assert.deepEqual(await bid(Alfa, item, null, { saw: 1 }), { state: 'no', why: 'round', round: 2, price: 28000 });
  await bid(Alfa, item, null, { saw: 2 }); await bid(Beta, item, null, { saw: 2 });
  await act(a, 'level', { level: 3 });
  await pass(a.id, 30);
  assert.deepEqual(await bid(Gama, item, null, { saw: 3 }), { state: 'no', why: 'left' });
  assert.equal((await see(Gama, a)).still_in, false); assert.equal((await see(Alfa, a)).inside, 2);
  await bid(Beta, item, null, { saw: 3 });
  await pass(a.id, 30);
  assert.equal((await call(Alfa.u, 'sp_auction', a.r.id)).phase, 'closing');
  await call(Alfa.u, 'rfq_auction_tick', a.id);
  assert.deepEqual(await winner(a), { v: Beta.v, p: 27000 });
  assert.deepEqual((await db.query('select vendor_id v, quote_total::float t from rfq_vendors where rfq_id = $1 order by 2', [a.r.id])).rows, [{ v: Beta.v, t: 27000 }, { v: Alfa.v, t: 28000 }, { v: Gama.v, t: 29000 }]);

  const b = await auction(plan), [i2] = b.items; // all stop at once: the last confirmed round counts, the earlier confirmation wins
  await bid(Gama, i2, null, { saw: 1 }); await bid(Alfa, i2, null, { saw: 1 });
  await finish(b, 61); assert.deepEqual(await winner(b), { v: Gama.v, p: 29000 });

  const c = await auction({ ...plan, until_none: true }), [i3] = c.items; // the last firm goes on alone
  await bid(Alfa, i3, null, { saw: 1 }); await bid(Beta, i3, null, { saw: 1 }); await pass(c.id, 30); await bid(Alfa, i3, null, { saw: 2 }); await pass(c.id, 30);
  assert.equal((await bid(Alfa, i3, null, { saw: 3 })).state, 'ok'); await finish(c, 61);
  assert.deepEqual(await winner(c), { v: Alfa.v, p: 27000 });

  const d = await auction({ ...plan, items: [{ start: 29000, step: 1000, limit: 28000 }] }), [i4] = d.items; // the lowest price is reached with two firms in
  for (const r of [1, 2]) { await bid(Beta, i4, null, { saw: r }); await bid(Alfa, i4, null, { saw: r }); await pass(d.id, 30); }
  await call(buyer, 'rfq_auction_tick', d.id); assert.deepEqual(await winner(d), { v: Beta.v, p: 28000 });
});

test('closed rounds: the running round is hidden from the buyer too; a price never goes up; firms leave between rounds', async () => {
  const a = await auction({ kind: 'sealed_rounds', rounds: 3, duration_s: 600 }), [item] = a.items;
  await bid(Alfa, item, 28888); await bid(Beta, item, 27777); await bid(Beta, item, 28111); // corrected within the round
  assert.deepEqual(await bid(Gama, item, 32001), { state: 'no', why: 'high', max: 32000 });
  let b = await board(a); const text = JSON.stringify([b, await call(boss, 'sp_auction', a.r.id, Beta.v), await as(boss, 'select * from notifications'), await as(boss, 'select * from audit_log')]);
  assert.doesNotMatch(text, /28888|27777|28111/); assert.deepEqual(b.firms.map((f) => [f.name, f.gave]), [['Alfa Vana', true], ['Beta Vana', true], ['Gama Vana', false]]);
  assert.equal((await see(Beta, a)).last, 28111); assert.equal((await see(Beta, a)).place, 2, 'the place of the RFQ prices: nothing of the running round shows');
  await pass(a.id, 604); assert.equal(await call(Alfa.u, 'rfq_auction_tick', a.id), 'between');
  b = await board(a); assert.equal(b.firms[1].items[item].amount, 28111); assert.equal((await see(Beta, a)).place, 1, 'after the round each firm learns where it stands');
  assert.deepEqual(await bid(Alfa, item, 20000, { sure: true }), { state: 'no', why: 'between' });
  await act(a, 'next_round', { keep: [Alfa.v, Beta.v] });
  assert.deepEqual(await bid(Gama, item, 20000), { state: 'no', why: 'out' });
  assert.deepEqual(await bid(Alfa, item, 28900), { state: 'no', why: 'high', max: 28888 });
  await bid(Alfa, item, 26000);
  await act(a, 'end', { note: 'İki tur yetti' });
  assert.deepEqual(await winner(a), { v: Alfa.v, p: 26000 });
});

test('one closed price: nobody sees anything before the end', async () => {
  const a = await auction({ kind: 'sealed' }), [item] = a.items;
  await bid(Gama, item, 26543); assert.doesNotMatch(JSON.stringify(await board(a)), /26543/);
  await finish(a); assert.deepEqual(await winner(a), { v: Gama.v, p: 26543 });
});

test('two envelopes: the prices open after every technical result, and only for who passed', async () => {
  const a = await auction({ kind: 'two_envelope' }), [item] = a.items;
  await bid(Alfa, item, 25111); await bid(Beta, item, 26222);
  await finish(a); assert.equal((await raw('select status from rfq_auctions where id = $1', [a.id])).status, 'between');
  assert.doesNotMatch(JSON.stringify(await board(a)), /25111|26222/);
  await assert.rejects(act(a, 'open'), /has not passed the technical evaluation/);
  await as(boss, `update rfq_vendors set tech_result = case when vendor_id = $2 then 'rejected' else 'accepted' end where rfq_id = $1`, [a.r.id, Alfa.v]);
  await act(a, 'open'); assert.deepEqual(await winner(a), { v: Beta.v, p: 26222 });
  assert.equal(JSON.stringify((await db.query('select * from rfq_quotes where rfq_id = $1 and vendor_id = $2 and round > 1', [a.r.id, Alfa.v])).rows), '[]', 'the price of the rejected firm is not passed on');
});

test('pause stops the clock for everybody; longer, out and cancel want a reason', async () => {
  const a = await auction(), [item] = a.items, left = async () => Math.round((await call(Alfa.u, 'sp_auction', a.r.id)).left);
  await pass(a.id, 600); assert.equal(await left(), 1200);
  await assert.rejects(act(a, 'pause'), /Write the reason/);
  await act(a, 'pause', { note: 'Bağlantı sorunu' });
  assert.deepEqual(await bid(Alfa, item, 29000), { state: 'no', why: 'paused' });
  await quietly([`update rfq_auctions set paused_at = paused_at - interval '300 seconds', starts_at = starts_at - interval '300 seconds', ends_at = ends_at - interval '300 seconds' where id = $1`, [a.id]]);
  assert.equal(await left(), 1200, 'the time left does not move'); assert.equal(await call(buyer, 'rfq_auction_tick', a.id), 'live');
  await act(a, 'resume'); assert.equal(await left(), 1200);
  await act(a, 'longer', { seconds: 600, note: 'Firmalar istedi' }); assert.equal(await left(), 1800);
  await bid(Alfa, item, 29000); await act(a, 'out', { vendor: Alfa.v, note: 'Kuralı bozdu' });
  assert.deepEqual(await bid(Alfa, item, 28000), { state: 'no', why: 'out' }); assert.equal((await see(Beta, a)).place, 1);
  await assert.rejects(as(boss, `update rfq set status = 'cancelled', cancel_reason = 'x' where id = $1`, [a.r.id]), /Cancel the auction/);
  await act(a, 'cancel', { note: 'Kapsam değişti' });
  assert.equal((await call(Beta.u, 'sp_auction', a.r.id)).end_note, 'Kapsam değişti');
  assert.equal((await raw(`select count(*)::int n from rfq_rounds where rfq_id = $1 and reason_code = 'auction'`, [a.r.id])).n, 0);
  assert.match((await raw('select number from rfq_auctions where id = $1', [await call(buyer, 'rfq_auction_save', a.r.id, '{}')])).number, /-A2$/);
});

test('a wrong bid is struck out only at the request of its firm; the buyer bids for a firm with a stamp', async () => {
  const a = await auction(), [item] = a.items;
  assert.equal((await bid(Gama, item, 3000, { sure: true })).id, undefined, 'the answer carries no number of the table: its gaps would tell how often the others bid');
  const { id } = await raw('select max(id)::int id from rfq_bids where auction_id = $1', [a.id]), mine = (await see(Gama, a)).bids;
  assert.deepEqual(mine.map((b) => b.id), mine.map((_, k) => k + 1), 'a firm counts its own prices only');
  await assert.rejects(act(a, 'strike', { bid: id, ok: true }), /no open request/);
  await assert.rejects(call(Alfa.u, 'sp_take_back', a.id, mine.length, 'yanlış'), /was not found/);
  await call(Gama.u, 'sp_take_back', a.id, mine.length, 'Bir sıfır eksik yazdım');
  assert.equal((await see(Gama, a)).last, 3000, 'it counts until the manager has decided');
  await pass(a.id, 1750); await act(a, 'strike', { bid: id, ok: true });
  const s = await see(Gama, a);
  assert.deepEqual([s.last, s.place, s.bids.at(-1).taken_back], [32000, 3, 'yes']);
  assert.equal((await raw('select ext_count c from rfq_auctions where id = $1', [a.id])).c, 1, 'the others get time to answer');
  await assert.rejects(call(buyer, 'rfq_bid_for', item, Gama.v, 29000, null, '', false), /Write the reason/);
  assert.equal((await call(buyer, 'rfq_bid_for', item, Gama.v, 29000, null, 'Telefonla bildirdi, interneti kesildi', false)).state, 'ok');
  assert.equal((await see(Gama, a)).bids.at(-1).by, 'buyer');
  await assert.rejects(call(colleague, 'rfq_bid_for', item, Gama.v, 28000, null, 'deneme', false), /Only the manager/);
});

test('line by line: each line has its own winner, and the target lifts the curtain', async () => {
  const a = await auction((r) => ({ scope: 'line', level: 2, target_level: 5, items: r.lines.map((l, i) => ({ name: `Kalem ${i + 1}`, lines: [l], target: [9500, 19000][i] })) })), [i1, i2] = a.items;
  assert.deepEqual([(await see(Gama, a, 0)).place, (await see(Gama, a, 1)).place], [3, 3], '12,000 against 10,000, and 20,000 three times');
  await bid(Gama, i1, null, { units: { [a.r.lines[0]]: 950 }, sure: true }); assert.equal((await see(Gama, a, 0)).target_met, true); assert.equal((await see(Alfa, a)).best, undefined);
  await bid(Alfa, i2, 19000); assert.equal((await see(Beta, a)).best, 9500, 'both targets are met: the best price opens');
  await finish(a);
  assert.deepEqual([await winner(a, 0), await winner(a, 1)], [{ v: Gama.v, p: 9500 }, { v: Alfa.v, p: 19000 }]);
  const award = (rows) => as(buyer, 'select rfq_save_awards($1,$2)', [a.r.id, JSON.stringify(rows.map(([l, v, q]) => ({ rfq_line_id: a.r.lines[l], vendor_id: v, qty: q })))]);
  await assert.rejects(award([[0, Alfa.v, 10], [1, Alfa.v, 20]]), /won by another firm/); await award([[0, Gama.v, 10], [1, Alfa.v, 20]]);
});

test('who did not accept the rules cannot bid; nobody from outside reads the board; the cron does what nobody pressed', async () => {
  const a = await auction({}, { accept: false }), [item] = a.items;
  assert.deepEqual(await bid(Alfa, item, 29000), { state: 'no', why: 'accept' });
  await call(Beta.u, 'sp_auction_accept', a.id, false); await call(Alfa.u, 'sp_auction_accept', a.id, true); assert.equal((await bid(Alfa, item, 29000)).state, 'ok');
  await assert.rejects(board(a, foreign), /not found/); await assert.rejects(board(a, Alfa.u), /not found/); await assert.rejects(call(Delta.u, 'sp_bid', item, 1, null, true, null), /not found/);
  assert.equal(await call(Delta.u, 'rfq_auction_tick', a.id), 'live', 'anybody may wake the clock, it does only what is due');
  await pass(a.id, 1900); await db.query('select rfq_auction_due()');
  assert.equal((await raw('select status from rfq_auctions where id = $1', [a.id])).status, 'ended');
  const events = (await board(a)).log.map((g) => g.what);
  assert.deepEqual([events[0], events.at(-1)], ['created', 'ended']);
});

test('the firms hear of a new plan, a reminder, a cancellation; each reads the reason the manager wrote', async () => {
  const r = await quoted(await rfq({ sealed: false }), ...tenders(...PRICES)), a = { r, id: await call(boss, 'rfq_auction_save', r.id, JSON.stringify({ manager: buyer, starts_at: new Date(Date.now() + 20 * 3600e3).toISOString() })) };
  assert.deepEqual((await board(a)).firms.map((f) => [f.name, f.currency, Object.values(f.first)[0]]), [['Alfa Vana', 'TRY', 30000], ['Beta Vana', 'TRY', 31000], ['Gama Vana', 'TRY', 32000]], 'before the start the board shows the prices of the RFQ');
  const people = await as(buyer, 'select * from rfq_auction_people($1)', [r.id]); assert.ok(people.some((p) => p.id === buyer)); assert.ok(!people.some((p) => p.id === Alfa.u));
  await assert.rejects(call(Alfa.u, 'rfq_auction_people', r.id), /not found/);
  const first = await call(boss, 'rfq_auction_ask', a.id); assert.deepEqual([first.again, first.mails.length], [false, 3]);
  await assert.rejects(call(buyer, 'rfq_auction_remind', a.id), /less than an hour ago/);
  await call(Alfa.u, 'sp_auction_accept', a.id, true);
  await quietly([`update rfq_auctions set approved_at = approved_at - interval '13 hours' where id = $1`, [a.id]]);
  const again = await call(buyer, 'rfq_auction_remind', a.id); assert.deepEqual([again.firms, again.mails.map((m) => m.firm)], [2, again.mails.map((m) => m.firm).filter((n) => n !== 'Alfa Vana')]); assert.equal(again.mails.length, 2);
  await assert.rejects(call(buyer, 'rfq_auction_remind_due'), /permission denied/);
  const due = async () => (await raw('select rfq_auction_remind_due() as x')).x;
  assert.deepEqual(await due(), [], 'reminded a moment ago'); await quietly([`update rfq_auctions set reminded_at = null where id = $1`, [a.id]]);
  const morning = await due(); assert.deepEqual([morning.length, morning[0].mails.length, morning[0].facts.id], [1, 3, r.id]); assert.deepEqual(await due(), [], 'once in a morning');
  assert.equal((await raw(`select count(*)::int n from notifications where user_id = $1 and title like '%starts on%'`, [buyer])).n, 1);
  await call(boss, 'rfq_auction_save', r.id, JSON.stringify({ step: 2 })); assert.equal((await call(boss, 'rfq_auction_ask', a.id)).again, true);
  const said = async () => (await call(Alfa.u, 'sp_auction', r.id)).said;
  await act(a, 'start_now'); assert.equal(await said(), undefined);
  await act(a, 'longer', { seconds: 600, note: 'Firmalar istedi' }); assert.deepEqual([(await said()).what, (await said()).note, (await said()).seconds], ['longer', 'Firmalar istedi', 600]);
  await act(a, 'pause', { note: 'Bağlantı sorunu' }); assert.deepEqual([(await said()).what, (await said()).note], ['paused', 'Bağlantı sorunu']);
  await act(a, 'resume'); assert.equal((await said()).what, 'longer');
  const off = await act(a, 'cancel', { note: 'Kapsam değişti' }); assert.deepEqual([off.status, off.mails.length], ['cancelled', 3]);
});

test('one step from the result to the award: each line to its winner, and a reason for every firm', async () => {
  const text = JSON.stringify({ won: 'Won the auction', lost: 'Another firm was lower', left: 'Was not in the auction', rejected: 'Technically rejected' });
  const a = await auction({ scope: 'line' }, { prices: [[Alfa, [1000, 1000]], [Beta, [1100, 900]], [Gama, [1200, 1000]]] }), won = (u) => as(u, 'select * from rfq_auction_won($1)', [a.r.id]), award = (u) => call(u, 'rfq_award_auction', a.r.id, text);
  await assert.rejects(award(buyer), /No auction of this RFQ has a result/); assert.equal((await won(buyer)).length, 0);
  await bid(Gama, a.items[0], 9000, { sure: true }); await finish(a);
  assert.deepEqual((await won(buyer)).map((w) => [a.r.lines.indexOf(w.rfq_line_id), w.vendor_id]).sort(), [[0, Gama.v], [1, Beta.v]]); assert.equal((await won(foreign)).length, 0);
  await raw(`insert into member_overrides(member_id, org_id, permission, effect, reason) select id, org_id, 'procurement.rfq.change', 'deny', 'test' from org_members where user_id = $1 returning id`, [colleague]);
  await assert.rejects(award(colleague), /not authorized/);
  assert.equal(await award(buyer), 2); assert.equal(await award(buyer), 2, 'a second press changes nothing');
  assert.deepEqual((await db.query('select l.item_no::int i, a.vendor_id v, a.qty::int q from rfq_awards a join rfq_lines l on l.id = a.rfq_line_id where l.rfq_id = $1 order by 1', [a.r.id])).rows, [{ i: 1, v: Gama.v, q: 10 }, { i: 2, v: Beta.v, q: 20 }]);
  const said = Object.fromEntries((await db.query('select vendor_id v, outcome o, reason_code c, reason_text t from rfq_award_decisions where rfq_id = $1', [a.r.id])).rows.map((d) => [d.v, `${d.o} ${d.c}: ${d.t}`]));
  assert.deepEqual(said, { [Alfa.v]: 'not_selected higher_price: Another firm was lower', [Beta.v]: 'selected lowest_compliant: Won the auction', [Gama.v]: 'selected lowest_compliant: Won the auction' });
  assert.equal((await raw('select status from rfq where id = $1', [a.r.id])).status, 'awarded');
  assert.match((await as(buyer, 'select eauction_no n from rp_rfq where id = $1', [a.r.id]))[0].n, /-A1$/, 'the RFQ report names the auction');
  await call(boss, 'rfq_auction_give_up', a.id, 'Kazanan firmalar vazgeçti', null); assert.equal((await won(buyer)).length, 0); await assert.rejects(award(buyer), /No auction of this RFQ has a result/);
});

test('the other screens: what an auction brought, how the firms answer, what waits on a desk, what the market asked', async () => {
  for (const [c, x] of [['USD', 40], ['EUR', 44]]) await raw(`insert into exchange_rates(currency, rate_date, rate_try) values ($1, current_date - 3, $2) returning id`, [c, x]);
  const usd = Number((await raw(`select rate_try r from exchange_rates where currency = 'USD' and rate_date <= current_date order by rate_date desc limit 1`)).r), near = (x, y) => assert.ok(Math.abs(Number(x) - y) < 0.01, `${x} is not ${y}`);
  const a = await auction({}, { prices: PRICES }), row = async (u, ...p) => (await as(u, 'select * from rfq_auction_facts($1, $2, $3)', [p[0] ?? null, p[1] ?? [a.r.id], p[2] ?? null]))[0], num = (x) => (x == null ? x : Number(x));
  let f = await row(buyer); assert.deepEqual([f.phase, f.firms, f.accepted, f.bidding, f.decided, f.first_price, f.value, f.manager], ['live', 3, 3, 0, false, null, null, buyer], 'a running auction tells no price');
  await bid(Beta, a.items[0], 24000, { sure: true }); await bid(Alfa, a.items[0], 27000); await finish(a);
  f = await row(buyer, null, null, Beta.v);
  assert.deepEqual([f.phase, f.bidding, f.decided, f.winners, num(f.first_price), num(f.last_price), num(f.value), f.place, f.won], ['ended', 2, true, [Beta.v], 30000, 24000, 24000, 1, 1]); near(num(f.usd) * 24000, 24000 / usd);
  f = await row(buyer, null, null, Gama.v); assert.deepEqual([f.place, f.won], [3, 0]);
  assert.equal(await row(foreign), undefined); assert.equal(await row(Alfa.u), undefined, 'a firm reads nothing here'); assert.equal(await row(buyer, new Date(Date.now() + 864e5)), undefined, 'older than asked');
  await raw(`insert into member_overrides(member_id, org_id, permission, effect, reason) select id, org_id, 'procurement.po_line.unit_price.view', 'deny', 'test' from org_members where user_id = $1 returning id`, [colleague]);
  f = await row(colleague, null, null, Beta.v); assert.deepEqual([f.decided, f.first_price, f.value, f.usd, f.place, f.won], [true, null, null, null, null, 1], 'without the price right: who won, but not for how much');
  assert.equal((await as(colleague, `select * from rfq_auction_prices('2020-01-01')`)).length, 0);

  const since = new Date(Date.now() - 365 * 864e5), facts = async (u, v) => (await as(u, 'select * from rfq_invite_facts($1, $2)', [since, v]))[0], solo = await vendor('Solo Vana');
  const quiet = await rfq({ sealed: false }); await call(buyer, 'rfq_invite', quiet.id, [solo, Delta.v], 'list'); await call(Delta.u, 'sp_answer', quiet.id, 'no', false, 'no_capacity', null);
  assert.equal(await facts(buyer, solo), undefined, 'there is still time to answer'); let d = await facts(buyer, Delta.v); assert.deepEqual([d.asked, d.answered, d.quoted, num(d.hours)], [1, 1, 0, 0]);
  await quietly([`update rfq set bid_close_at = now() - interval '1 day' where id = $1`, [quiet.id]], [`update rfq_invites set sent_at = sent_at - interval '30 hours' where rfq_id = $1`, [quiet.id]]);
  d = await facts(buyer, solo); assert.deepEqual([d.asked, d.answered, d.hours, d.auctions], [1, 0, null, 0]); assert.equal(num((await facts(buyer, Delta.v)).hours), 30); assert.equal(await facts(foreign, solo), undefined);
  const beta = await facts(buyer, Beta.v); assert.ok(beta.auctions >= beta.joined && beta.joined >= beta.won && beta.won > 0); assert.ok((await as(buyer, 'select * from rfq_invite_facts($1)', [since])).some((x) => x.vendor_id === Beta.v && x.won === beta.won));

  const open = await rfq({ sealed: false }); await call(buyer, 'rfq_invite', open.id, [Alfa.v, solo], 'list'); await call(Alfa.u, 'sp_answer', open.id, 'yes', true, null, null); await call(Alfa.u, 'sp_say', open.id, 'Teslim yeri neresi?', 'chat');
  const work = async (u, id) => (await as(u, 'select * from rfq_work()')).find((x) => x.rfq_id === id);
  let w = await work(colleague, open.id); assert.deepEqual([w.buyer, w.asked, w.inside, w.quoted, w.silent, w.unread], [buyer, 2, 1, 0, 1, 1], 'the buyer has not read it, whoever looks');
  await call(buyer, 'rfq_read', open.id, Alfa.v); w = await work(buyer, open.id); assert.equal(w.unread, 0); assert.equal(await work(foreign, open.id), undefined); assert.equal((await as(Alfa.u, 'select * from rfq_work()')).length, 0);

  const paid = (await as(buyer, `select * from rfq_auction_prices('2020-01-01')`)).filter((x) => x.rfq_id === a.r.id);
  assert.deepEqual(paid.map((x) => [x.key, x.firms]), [['boru 1|EA', 3], ['boru 2|EA', 3]]); near(paid.reduce((t, x, i) => t + Number(x.price) * (i + 1) * 10, 0), 24000 / usd); near(paid[0].before, 1000 / usd);
  assert.deepEqual((await as(buyer, 'select auction, auction_at from v_rfq_list where id = $1', [a.r.id])).map((x) => [x.auction, !!x.auction_at]), [['ended', true]]); assert.equal((await as(buyer, 'select auction from v_rfq_list where id = $1', [open.id]))[0].auction, null);
  const soon = await auction({}, { begin: false }); assert.equal((await as(buyer, 'select auction from v_rfq_list where id = $1', [soon.r.id]))[0].auction, 'soon');

  const share = await call(buyer, 'rfq_auction_share', since); assert.deepEqual([share.n, share.auctions, share.large], [0, 0, []]); assert.equal((await call(foreign, 'rfq_auction_share', since)).n, 0);
});

test('a result goes on as a blanket agreement; the price of a transport is asked with an RFQ', async () => {
  const a = await auction({}, { prices: PRICES }); await bid(Beta, a.items[0], 27900); await finish(a);
  await assert.rejects(call(buyer, 'ba_from_award', a.r.id, Beta.v), /Record the award first/);
  await call(buyer, 'rfq_award_auction', a.r.id, '{"won":"Won the auction","lost":"Another firm was lower"}');
  await assert.rejects(call(buyer, 'ba_from_award', a.r.id, Alfa.v), /Record the award first/); await assert.rejects(call(foreign, 'ba_from_award', a.r.id, Beta.v), /not found|not authorized/); await assert.rejects(call(Beta.u, 'ba_from_award', a.r.id, Beta.v), /not authorized/);
  const id = await call(buyer, 'ba_from_award', a.r.id, Beta.v), ba = await raw('select number, status, vendor_id v, currency c, rfq_id r from ba where id = $1', [id]);
  assert.deepEqual([ba.status, ba.v, ba.c, ba.r], ['draft', Beta.v, 'TRY', a.r.id]); assert.ok(ba.number);
  const items = (await db.query('select description d, qty::float q, unit_price::float p from ba_items where ba_id = $1 order by item_no', [id])).rows;
  assert.deepEqual(items.map((i) => [i.d, i.q]), [['Boru 1', 10], ['Boru 2', 20]]); assert.ok(Math.abs(items.reduce((t, i) => t + i.p * i.q, 0) - 27900) < 0.01);
  await assert.rejects(call(buyer, 'ba_from_award', a.r.id, Beta.v), /was already opened/);

  const prj = (await raw('select project_id p from rfq where id = $1', [a.r.id])).p, voyage = (await raw(`insert into voyages(org_id, description, origin_city, origin_country, dest_city, dest_country) values ($1, 'Vana sevkiyatı', 'Ankara', 'Türkiye', 'Bakü', 'Azerbaycan') returning id`, [org])).id;
  const ship = async (text, kg, v = null) => (await raw(`insert into shipments(org_id, project_id, description, gross_weight, voyage_id) values ($1, $2, $3, $4, $5) returning id`, [org, prj, text, kg, v])).id, s1 = await ship('Vana kasası', 1200, voyage), s2 = await ship('Boru demeti', 800, voyage), s3 = await ship('Pompa', null);
  for (const [n, kg, m3] of [['1', 500, 2.5], ['2', 650, 3]]) await raw(`insert into packs(org_id, shipment_id, pack_no, gross_weight, volume_m3) values ($1, $2, $3, $4, $5) returning id`, [org, s1, n, kg, m3]);
  const due = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), ask = (u, v, s, t = 'Nakliye') => call(u, 'rfq_for_freight', v, s, t, due);
  await assert.rejects(ask(buyer, voyage, s1), /Choose a voyage or a shipment/); await assert.rejects(ask(buyer, null, s1, ' '), /Enter a title/); await assert.rejects(ask(foreign, voyage, null), /no shipment|not authorized/);
  const q = await call(buyer, 'rfq_for_freight', voyage, null, 'Ankara – Bakü nakliye', due), lines = (await db.query('select description d, size_info z, qty::float q, unit u from rfq_lines where rfq_id = $1 order by item_no', [q])).rows;
  assert.equal(lines.length, 2); assert.match(lines[0].d, /Vana kasası · Ankara, Türkiye → Bakü, Azerbaycan$/); assert.deepEqual(lines.map((l) => [l.z, l.q, l.u]), [['2 pcs · 1150 kg · 5.5 m³', 1, 'LOT'], ['800 kg', 1, 'LOT']]);
  assert.deepEqual(await raw('select tbe_required t, voyage_id v, buyer b, status s from rfq where id = $1', [q]), { t: false, v: voyage, b: buyer, s: 'open' });
  const carrier = (await raw(`insert into vendors(org_id, name, status, category_codes, email) values ($1, 'Kervan Taşıma', 'active', '{LOJISTIK}', 'satis@kervan.example') returning id`, [org])).id, firms = (r) => as(buyer, 'select vendor_id v, lines from rfq_firm_list($1)', [r]);
  assert.deepEqual(await firms(q), [{ v: carrier, lines: [1, 2] }], 'a transport finds the carriers'); assert.ok(!(await firms(a.r.id)).some((x) => x.v === carrier), 'and nothing else does');
  const abroad = (await raw(`insert into voyages(org_id, description) values ((select org_id from org_members where user_id = $1), 'Başka kurum') returning id`, [foreign])).id; await assert.rejects(raw('update rfq set voyage_id = $2 where id = $1 returning id', [q, abroad]), /another organisation/);
  await assert.rejects(ask(buyer, voyage, null), /already asked in RFQ/); assert.ok(await ask(buyer, null, s3)); assert.ok(s2);
});

// ───────────── The second package of kinds ─────────────
test('Vickrey: the lowest closed price wins and is paid the second lowest', async () => {
  const a = await auction({ kind: 'vickrey' });
  assert.deepEqual(await raw('select level, rounds from rfq_auctions where id = $1', [a.id]), { level: 0, rounds: 1 });
  assert.equal((await call(Alfa.u, 'sp_auction', a.r.id)).engine, 'sealed');
  assert.equal((await bid(Alfa, a.items[0], 27000)).state, 'ok'); assert.equal((await bid(Beta, a.items[0], 28500)).state, 'ok');
  assert.equal((await see(Alfa, a)).place, undefined, 'closed until the end');
  assert.equal(await finish(a, 90000), 'ended');
  assert.deepEqual(await raw('select winner_id as v, win_score::float as p, pay::float as pay from rfq_auction_items where id = $1', [a.items[0]]), { v: Alfa.v, p: 27000, pay: 28500 });
  const mine = await see(Alfa, a), other = await see(Beta, a);
  assert.deepEqual([mine.won, mine.pay, mine.last], [true, 28500, 27000]); assert.equal(other.pay, undefined);
  // The quote round of the RFQ carries what is paid: the winner at the second price, everybody else at its own.
  const q = await db.query(`select vendor_id as v, sum(q.unit_price * l.qty)::float as t from rfq_quotes q join rfq_lines l on l.id = q.rfq_line_id where q.rfq_id = $1 and q.round = (select result_round from rfq_auctions where id = $2) group by 1`, [a.r.id, a.id]);
  const total = Object.fromEntries(q.rows.map((x) => [x.v, x.t]));
  assert.deepEqual([total[Alfa.v], total[Beta.v], total[Gama.v]], [28500, 28500, 32000]);
  assert.equal((await board(a)).items[0].pay, 28500);
});
test('Vickrey with one firm: there is no second price, it is paid its own', async () => {
  const a = await auction({ kind: 'vickrey' }, { prices: [PRICES[0]] });
  await bid(Alfa, a.items[0], 29000); await finish(a, 90000);
  assert.deepEqual(await raw('select win_score::float as p, pay::float as pay from rfq_auction_items where id = $1', [a.items[0]]), { p: 29000, pay: 29000 });
});
test('elimination: only the firms with the lowest first prices take part; the others are told why', async () => {
  const r = await quoted(await rfq({ sealed: false }), ...tenders(...PRICES));
  const id = await call(boss, 'rfq_auction_save', r.id, JSON.stringify({ kind: 'knockout', keep: 3, starts_at: new Date(Date.now() + 60e3).toISOString() }));
  await assert.rejects(call(boss, 'rfq_auction_ask', id), /more firms than go on/);
  const a = await auction({ kind: 'knockout', keep: 2 });
  assert.deepEqual((await db.query(`select vendor_id as v, state, out_note from rfq_auction_firms where auction_id = $1 and state = 'out'`, [a.id])).rows, [{ v: Gama.v, state: 'out', out_note: 'knockout' }]);
  const gone = await call(Gama.u, 'sp_auction', a.r.id);
  assert.deepEqual([gone.state, gone.out_note, gone.rules.keep], ['out', 'knockout', 2]);
  assert.deepEqual(await bid(Gama, a.items[0], 20000), { state: 'no', why: 'out' });
  assert.equal((await see(Beta, a)).place, 2); assert.equal((await bid(Beta, a.items[0], 29000)).state, 'ok'); assert.equal((await see(Beta, a)).place, 1);
  await finish(a); assert.deepEqual(await winner(a), { v: Beta.v, p: 29000 });
  assert.equal((await db.query(`select 1 from rfq_quotes where rfq_id = $1 and vendor_id = $2 and round = (select result_round from rfq_auctions where id = $3)`, [a.r.id, Gama.v, a.id])).rowCount, 0, 'no auction price for a firm that did not take part');
});
test('English, then Dutch: the best firms go on; the price rises from below the best price, and the first "yes" wins', async () => {
  const a = await auction({ kind: 'two_stage', keep: 2, depth: 10, interval_s: 30 });
  assert.deepEqual(await raw('select keep, depth::float as depth, gap_s from rfq_auctions where id = $1', [a.id]), { keep: 2, depth: 10, gap_s: 120 });
  assert.equal((await bid(Beta, a.items[0], 28000)).state, 'ok');
  assert.equal(await finish(a), 'ended');
  assert.deepEqual(await winner(a), { v: Beta.v, p: 28000 });
  const c = await raw(`select id, kind, status, number, parent_id, extract(epoch from starts_at - now())::int as wait from rfq_auctions where parent_id = $1`, [a.id]);
  assert.deepEqual([c.kind, c.status, c.parent_id, c.wait > 100 && c.wait <= 120], ['dutch', 'scheduled', a.id, true]); assert.match(c.number, /-A1-2$/);
  assert.deepEqual((await db.query('select vendor_id as v from rfq_auction_firms where auction_id = $1 order by 1', [c.id])).rows.map((x) => x.v).sort(), [Alfa.v, Beta.v].sort());
  assert.deepEqual(await raw('select start_price::float as s, step::float as d, limit_price::float as l from rfq_auction_items where auction_id = $1', [c.id]), { s: 25200, d: 280, l: 27720 });
  // While the second stage is to come, the first decides nothing yet.
  assert.equal((await wonBy(a.r.id)).length, 0);
  assert.equal((await call(Gama.u, 'sp_auction', a.r.id)).number.endsWith('-A1'), true, 'who does not go on sees the first stage');
  const soon = await call(Alfa.u, 'sp_auction', a.r.id);
  assert.deepEqual([soon.kind, soon.phase, soon.stage, soon.parent.endsWith('-A1'), !!soon.accepted_at], ['dutch', 'soon', 2, true, true]);
  const second = { r: a.r, id: c.id, items: [(await raw('select id from rfq_auction_items where auction_id = $1', [c.id])).id] };
  await pass(c.id, 120 + 65); await call(buyer, 'rfq_auction_tick', c.id);
  const now = await see(Alfa, second);
  assert.deepEqual([now.step, now.price], [2, 25760]);
  assert.deepEqual(await bid(Alfa, second.items[0], null, { saw: 25760 }), { state: 'ok', amount: 25760 });
  assert.deepEqual(await raw('select status from rfq_auctions where id = $1', [c.id]), { status: 'ended' });
  assert.deepEqual(await winner(second), { v: Alfa.v, p: 25760 });
  const won = await wonBy(a.r.id);
  assert.deepEqual([...new Set(won.map((x) => x.vendor_id))], [Alfa.v]); assert.match(won[0].number, /-A1-2$/);
});
test('English, then Dutch: when nobody says yes, the best price of the first stage stands; giving up covers both stages', async () => {
  const a = await auction({ kind: 'two_stage', interval_s: 30 });
  await bid(Gama, a.items[0], 27000); await finish(a);
  const c = await raw(`select id from rfq_auctions where parent_id = $1`, [a.id]);
  assert.equal((await raw('select count(*)::int n from rfq_auction_firms where auction_id = $1', [c.id])).n, 3);
  await pass(c.id, 120 + 11 * 30); assert.equal(await call(buyer, 'rfq_auction_tick', c.id), 'ended');
  assert.deepEqual(await raw('select winner_id as v, win_score::float as p from rfq_auction_items where auction_id = $1', [c.id]), { v: Gama.v, p: 27000 });
  assert.deepEqual([...new Set((await wonBy(a.r.id)).map((x) => x.vendor_id))], [Gama.v]);
  await call(boss, 'rfq_auction_give_up', c.id, 'The need was cancelled by the project.', true);
  assert.equal((await raw('select count(*)::int n from rfq_auctions where rfq_id = $1 and given_up_at is not null', [a.r.id])).n, 2);
  assert.equal((await wonBy(a.r.id)).length, 0);
});
test('open, then closed: the open part ends at a moment nobody can read; the best and the near ones give one last closed price', async () => {
  const a = await auction({ kind: 'open_sealed', near: 5, keep: 2, random_s: 600, final_s: 300 });
  const plan = await raw('select ext_max, random_s, final_s, near::float as near from rfq_auctions where id = $1', [a.id]);
  assert.deepEqual(plan, { ext_max: 0, random_s: 600, final_s: 300, near: 5 });
  const extra = (await raw('select extra_s from rfq_auction_ends where auction_id = $1', [a.id])).extra_s;
  assert.ok(extra >= 0 && extra <= 600);
  await assert.rejects(as(buyer, 'select * from rfq_auction_ends'), /permission denied/);
  assert.doesNotMatch(JSON.stringify(await board(a)), /extra_s/);
  await quietly([`update rfq_auction_ends set extra_s = 300 where auction_id = $1`, [a.id]]);
  await bid(Beta, a.items[0], 29000); await bid(Gama, a.items[0], 29500);
  await pass(a.id, 1800 + 200);   // 200 seconds after the time on the clock: still open, and nobody is told for how long
  assert.equal(await call(buyer, 'rfq_auction_tick', a.id), 'live');
  const open = await call(Alfa.u, 'sp_auction', a.r.id);
  assert.deepEqual([open.phase, open.left, open.rules.random_s], ['live', 0, 600]);
  assert.equal((await bid(Alfa, a.items[0], 28900)).state, 'ok');
  await pass(a.id, 110); assert.equal(await call(buyer, 'rfq_auction_tick', a.id), 'ended');
  const c = await raw(`select id, kind, duration_s from rfq_auctions where parent_id = $1`, [a.id]);
  assert.deepEqual([c.kind, c.duration_s], ['sealed', 300]);
  // Alfa 28,900 leads; Beta at 29,000 is within 5 percent; Gama at 29,500 too.
  assert.equal((await raw('select count(*)::int n from rfq_auction_firms where auction_id = $1', [c.id])).n, 3);
  const second = { r: a.r, id: c.id, items: [(await raw('select id from rfq_auction_items where auction_id = $1', [c.id])).id] };
  await pass(c.id, 125); await call(buyer, 'rfq_auction_tick', c.id);
  assert.deepEqual(await bid(Beta, second.items[0], 29100), { state: 'no', why: 'high', max: 29000 });
  assert.equal((await bid(Beta, second.items[0], 28000)).state, 'ok');
  assert.doesNotMatch(JSON.stringify(await board(second)), /28000/);
  await pass(c.id, 310); assert.equal(await call(buyer, 'rfq_auction_tick', c.id), 'ended');
  assert.deepEqual(await winner(second), { v: Beta.v, p: 28000 });
});
test('rounds in turn: one firm at a time, the highest price first and the lowest last; the order follows the prices', async () => {
  const a = await auction({ kind: 'turns', rounds: 2, interval_s: 120 });
  assert.deepEqual(await raw('select level, rounds, extract(epoch from ends_at - starts_at)::int as s from rfq_auctions where id = $1', [a.id]), { level: 6, rounds: 2, s: 2 * 3 * 120 });
  const turn = async (f) => (await call(f.u, 'sp_auction', a.r.id)).turn, [item] = a.items;
  // First prices: Alfa 30,000, Beta 31,000, Gama 32,000. Gama speaks first, Alfa last.
  { const { next_in, ...t } = await turn(Gama); assert.deepEqual(t, { round: 1, mine: true, n: 3, pos: 1, my_pos: 1, over: false }); assert.ok(next_in > 110 && next_in <= 120); }
  const wait = await turn(Alfa); assert.deepEqual([wait.mine, wait.my_pos, Math.round(wait.wait / 10)], [false, 3, 24]);
  assert.deepEqual(await bid(Alfa, item, 29000), { state: 'no', why: 'turn' });
  assert.equal((await bid(Gama, item, 29500)).state, 'ok');
  assert.deepEqual(await bid(Gama, item, 29400), { state: 'no', why: 'high', max: 29205 }); assert.equal((await bid(Gama, item, 29000)).state, 'ok', 'within its time a firm may improve its price');
  await pass(a.id, 125); assert.equal((await turn(Beta)).mine, true); assert.deepEqual(await bid(Gama, item, 29000), { state: 'no', why: 'turn' });
  assert.deepEqual([(await see(Beta, a)).place, (await see(Beta, a)).best], [3, 29000]);
  await pass(a.id, 120); assert.equal((await bid(Alfa, item, 29200)).state, 'ok');   // Beta let its turn pass
  // Round 2: Beta 31,000 first, then Alfa 29,200, then Gama 29,000.
  await pass(a.id, 120); const t2 = (await board(a)).turn;
  assert.deepEqual([t2.round, t2.pos, t2.vendor, t2.order], [2, 1, Beta.v, [Beta.v, Alfa.v, Gama.v]]);
  assert.equal((await bid(Beta, item, 28000)).state, 'ok');
  await pass(a.id, 120); assert.equal((await turn(Alfa)).mine, true); assert.equal((await bid(Alfa, item, 27900)).state, 'ok');
  assert.equal((await turn(Beta)).wait, undefined, 'who has spoken in the last round has no turn to wait for');
  assert.equal(await call(buyer, 'rfq_auction_tick', a.id), 'live');
  await pass(a.id, 240); assert.equal(await call(buyer, 'rfq_auction_tick', a.id), 'ended');
  assert.deepEqual(await winner(a), { v: Alfa.v, p: 27900 });
  assert.deepEqual((await db.query('select stage, count(*)::int n from rfq_bids where auction_id = $1 group by 1 order by 1', [a.id])).rows, [{ stage: 0, n: 3 }, { stage: 1, n: 3 }, { stage: 2, n: 2 }]);
});
test('rounds in turn: a pause stops the turn, and a firm that is taken out loses its place in the line', async () => {
  const a = await auction({ kind: 'turns', rounds: 1, interval_s: 60 });
  await pass(a.id, 20); await act(a, 'pause', { note: 'A firm lost its connection.' });
  await pass(a.id, 300); assert.deepEqual([(await board(a)).phase, (await board(a)).turn.vendor], ['paused', Gama.v]);
  assert.deepEqual(await bid(Gama, a.items[0], 29000), { state: 'no', why: 'paused' });
  await act(a, 'resume'); assert.equal((await bid(Gama, a.items[0], 29000)).state, 'ok');
  await act(a, 'out', { vendor: Beta.v, note: 'The firm withdrew its quote by phone.' });
  const t = (await board(a)).turn; assert.deepEqual([t.n, t.order], [2, [Gama.v, Alfa.v]]);
});
test('rate auction: the firms compete with a discount on the list prices; every line gets the same discount', async () => {
  const r0 = await quoted(await rfq({ sealed: false, lines: 2 }), ...tenders(...PRICES));
  await assert.rejects(call(boss, 'rfq_auction_save', r0.id, JSON.stringify({ kind: 'rate' })), /list price of every item/);
  const list = (r) => ({ items: [{ name: 'Valves', list: { [r.lines[0]]: 1100, [r.lines[1]]: 1050 } }] });
  const a = await auction((r) => ({ kind: 'rate', ...list(r) }), { prices: [PRICES[0], PRICES[1], [Gama, [1300, 1000]]] }), [item] = a.items;
  assert.deepEqual(await raw('select start_price::float as list, (select proxies from rfq_auctions where id = i.auction_id) as proxies from rfq_auction_items i where id = $1', [item]), { list: 32000, proxies: false });
  // Gama asked 33,000 in the RFQ, more than the list price: it starts without a price and may not go above the list.
  const g = await see(Gama, a); assert.deepEqual([g.list, g.last, g.max], [32000, undefined, 32000]);
  assert.deepEqual(await bid(Gama, item, 32500), { state: 'no', why: 'high', max: 32000 });
  assert.equal((await see(Alfa, a)).place, 1);
  assert.equal((await bid(Beta, item, 28800)).state, 'ok');   // 10 percent
  const units = (await raw(`select units from rfq_bids where auction_id = $1 and vendor_id = $2 order by id desc limit 1`, [a.id, Beta.v])).units;
  assert.deepEqual([units[a.r.lines[0]], units[a.r.lines[1]]], [990, 945]);
  assert.deepEqual(await bid(Beta, item, null, { units: { [a.r.lines[0]]: 100, [a.r.lines[1]]: 100 } }), { state: 'no', why: 'empty' }, 'no unit prices of its own in a rate auction');
  await finish(a); assert.deepEqual(await winner(a), { v: Beta.v, p: 28800 });
  const q = await db.query(`select q.unit_price::float as p from rfq_quotes q join rfq_lines l on l.id = q.rfq_line_id where q.rfq_id = $1 and q.vendor_id = $2 and q.round = (select result_round from rfq_auctions where id = $3) order by l.item_no`, [a.r.id, Beta.v, a.id]);
  assert.deepEqual(q.rows.map((x) => x.p), [990, 945]);
  assert.deepEqual(Object.values((await board(a)).items[0].list).sort(), [1050, 1100]);
});

// ───── 0191: several criteria, Yankee, Brazilian, package bids, sale ─────
const raws = async (sql, p = []) => (await db.query(sql, p)).rows;
const offer = (f, item, amount, terms, more = {}) => call(f.u, 'sp_bid', item, amount, null, more.sure ?? false, null, terms ? JSON.stringify(terms) : null, null);
const take = (f, item, qty, saw = null) => call(f.u, 'sp_bid', item, null, null, false, saw, null, qty);
const wins = async (r) => (await wonBy(r)).map((w) => [w.rfq_line_id, w.vendor_id, Number(w.qty)]);
const award = (r) => call(boss, 'rfq_award_auction', r, JSON.stringify({ won: 'Kazandı', lost: 'Kaybetti', left: 'Katılmadı', rejected: 'Uygun değil' }));
const unitOf = async (a, f) => Number((await raw(`select q.unit_price from rfq_quotes q where q.rfq_id = $1 and q.vendor_id = $2 and q.round = (select result_round from rfq_auctions where id = $3) order by q.rfq_line_id limit 1`, [a.r.id, f.v, a.id]))?.unit_price);

test('several criteria: payment, delivery and warranty count as a percentage of the price', async () => {
  const CRIT = { pay: { ref: 30, pct: 1, cap: 90 }, lead: { ref: 42, pct: 1, cap: 14 }, warranty: { ref: 12, pct: 2, cap: 36 } };
  const r0 = await quoted(await rfq({ sealed: false }), ...tenders(...PRICES)), save = (criteria) => call(boss, 'rfq_auction_save', r0.id, JSON.stringify({ kind: 'criteria', criteria }));
  await assert.rejects(save({}), /at least one criterion/);
  await assert.rejects(save({ pay: { ref: 30 } }), /usual value and the percentage/);
  await assert.rejects(save({ lead: { ref: 30, pct: 1, cap: 40 } }), /at least as good/);
  const a = await auction({ kind: 'criteria', criteria: CRIT, scope: 'line', proxies: true }), [item] = a.items;
  assert.deepEqual(await raw('select scope, proxies from rfq_auctions where id = $1', [a.id]), { scope: 'total', proxies: false });
  const x = await see(Alfa, a); assert.equal(x.terms.warranty, 12); assert.equal(x.terms.pay, 30);
  const lead = x.terms.lead, base = 1 + (Math.max(lead, 14) - 42) / 7 / 100;
  assert.ok(Math.abs(x.value - 30000 * base) < 0.02, 'the terms of the quote count from the start');
  assert.deepEqual(await offer(Beta, item, 30000, { pay: 60, lead: 28 }), { state: 'no', why: 'terms' });
  assert.deepEqual(await offer(Beta, item, 30000, { pay: 60, lead: 'x', warranty: 12 }), { state: 'no', why: 'terms' });
  // 60 more days of payment: 2 %, two weeks earlier: 2 %, a year more warranty: 2 %. 30,000 counts as 28,200.
  assert.equal((await offer(Beta, item, 30000, { pay: 90, lead: 28, warranty: 24 })).state, 'ok');
  const b = await see(Beta, a); assert.deepEqual([b.value, b.place, b.last], [28200, 1, 30000]);
  assert.equal((await see(Alfa, a)).place, 2, 'the better offer leads although the price is not lower');
  // Beyond the last value that counts nothing is gained: the same value is no improvement.
  const no = await offer(Beta, item, 30000, { pay: 300, lead: 28, warranty: 24 }); assert.deepEqual([no.state, no.why], ['no', 'high']);
  assert.equal((await offer(Beta, item, 29500, null)).state, 'ok', 'without new terms the last ones stand');
  assert.equal((await see(Beta, a)).value, 27730);
  await finish(a); assert.deepEqual(await winner(a), { v: Beta.v, p: 27730 });
  assert.deepEqual(await raw('select payment_terms, lead_days from rfq_vendors where rfq_id = $1 and vendor_id = $2', [a.r.id, Beta.v]), { payment_terms: '90 gün', lead_days: 28 });
  const q = await raws('select unit_price::float p, lead_days from rfq_quotes where rfq_id = $1 and vendor_id = $2 and round = (select result_round from rfq_auctions where id = $3)', [a.r.id, Beta.v, a.id]);
  assert.deepEqual(q.map((z) => z.lead_days), [28, 28], 'the order takes the price and the terms that won');
  const sum = await raw('select sum(q.unit_price * l.qty)::float s from rfq_quotes q join rfq_lines l on l.id = q.rfq_line_id where q.rfq_id = $1 and q.vendor_id = $2 and q.round = (select result_round from rfq_auctions where id = $3)', [a.r.id, Beta.v, a.id]);
  assert.equal(sum.s, 29500);
});

const QTY = (more) => (r) => ({ items: r.lines.map((l, n) => ({ name: 'L' + n, lines: [l], start: 800, step: 10, limit: 1000 })), interval_s: 60, ...more });
test('Yankee: firms take a part of the quantity at the price of the moment, and each part keeps its price', async () => {
  const a = await auction(QTY({ kind: 'yankee' })), [one, two] = a.items; // 10 and 20 pieces
  let s = await see(Alfa, a); assert.deepEqual([s.need, s.left, s.price, s.step, s.by], [10, 10, 800, 0, 10]);
  assert.deepEqual(await take(Alfa, one, 0), { state: 'no', why: 'qty' });
  assert.deepEqual(await take(Alfa, one, 11), { state: 'no', why: 'much', max: 10 });
  assert.equal((await take(Alfa, one, 4, 800)).state, 'ok');
  await pass(a.id, 120);
  assert.deepEqual(await take(Beta, one, 6, 800), { state: 'no', why: 'price', price: 820 }, 'an old price on the screen does not count');
  assert.deepEqual(await take(Beta, one, 7, 820), { state: 'no', why: 'much', max: 6 });
  assert.equal((await take(Alfa, one, 2, 820)).state, 'ok', 'a firm may take more later');
  s = await see(Gama, a); assert.deepEqual([s.left, s.mine, s.price], [4, undefined, 820]); assert.doesNotMatch(JSON.stringify(s), /Alfa|vendor/);
  assert.equal((await take(Beta, one, 4, 820)).state, 'ok');
  assert.deepEqual(await take(Gama, one, 1), { state: 'no', why: 'over' });
  assert.equal((await take(Gama, two, 5, 820)).state, 'ok');
  await finish(a); // the second item is not filled: the price rises to its limit and it ends
  assert.equal((await raw('select status from rfq_auctions where id = $1', [a.id])).status, 'ended');
  assert.deepEqual((await wins(a.r.id)).sort(), [[a.r.lines[0], Alfa.v, 6], [a.r.lines[0], Beta.v, 4], [a.r.lines[1], Gama.v, 5]].sort());
  s = await see(Alfa, a); assert.deepEqual([s.won, s.share], [true, { qty: 6, unit_price: 806.6667 }], '4 at 800 and 2 at 820');
  assert.equal((await see(Gama, a)).won, false);
  const bo = await board(a); assert.deepEqual(bo.items[0].shares.map((z) => [z.vendor, z.qty]), [[Alfa.v, 6], [Beta.v, 4]]); assert.deepEqual([bo.items[1].need, bo.items[1].taken], [20, 5]);
  await award(a.r.id);
  assert.deepEqual((await raws('select vendor_id, qty::float from rfq_awards where rfq_line_id = $1 order by qty desc', [a.r.lines[0]])).map((z) => [z.vendor_id, z.qty]), [[Alfa.v, 6], [Beta.v, 4]]);
  await assert.rejects(as(boss, 'insert into rfq_awards(rfq_line_id, vendor_id, qty) values ($1, $2, 1)', [a.r.lines[0], Gama.v]), /won by another firm/);
  const facts = (await as(boss, 'select * from rfq_auction_facts(null, $1)', [[a.r.id]]))[0]; assert.equal(facts.winners.length, 3); assert.equal(Number(facts.value), 4 * 800 + 6 * 820 + 5 * 820);
});

test('Brazilian: the price falls while the firms still cover the need; who stays longest comes first', async () => {
  const plan = (r) => ({ kind: 'brazil', scope: 'line', interval_s: 60, items: r.lines.map((l, n) => ({ name: 'L' + n, lines: [l], start: 1000, step: 50, limit: n ? 950 : 700 })) });
  const a = await auction(plan), [one, two] = a.items; // 10 and 20 pieces
  assert.deepEqual(await take(Alfa, one, 11, 1), { state: 'no', why: 'much', max: 10 });
  assert.equal((await take(Alfa, one, 3, 1)).state, 'ok'); assert.equal((await take(Alfa, one, 8, 1)).state, 'ok', 'until the round ends the quantity can be corrected');
  assert.equal((await take(Beta, one, 7, 1)).state, 'ok'); await take(Gama, two, 12, 1);
  let s = await see(Alfa, a); assert.deepEqual([s.step, s.price, s.mine, s.cap, s.confirmed], [1, 1000, 8, 10, true]);
  await pass(a.id, 60); // 15 of 10 offered: round 2 at 950. The second item got 12 of 20 and is over.
  s = await see(Alfa, a); assert.deepEqual([s.step, s.price, s.cap, s.still_in, s.confirmed], [2, 950, 8, true, false]);
  assert.equal((await see(Alfa, a, 1)).over, true);
  assert.deepEqual(await take(Gama, one, 2), { state: 'no', why: 'left' });
  assert.deepEqual(await take(Alfa, one, 9), { state: 'no', why: 'more', max: 8 });
  assert.deepEqual(await take(Alfa, one, 8, 1), { state: 'no', why: 'round', round: 2, price: 950 });
  await take(Alfa, one, 6, 2); await take(Beta, one, 7, 2);
  await pass(a.id, 60); // 13 still cover 10: round 3 at 900
  await take(Beta, one, 5, 3);
  await pass(a.id, 60); await call(buyer, 'rfq_auction_tick', a.id); // only 5 of 10: the price of round 2 stands
  assert.equal((await raw('select status from rfq_auctions where id = $1', [a.id])).status, 'ended');
  // Beta first with the 5 it still offered at 900, then by time at 950: Alfa 5 of its 6.
  assert.deepEqual((await wins(a.r.id)).filter((w) => w[0] === a.r.lines[0]).sort(), [[a.r.lines[0], Alfa.v, 5], [a.r.lines[0], Beta.v, 5]].sort());
  assert.deepEqual((await wins(a.r.id)).filter((w) => w[0] === a.r.lines[1]), [[a.r.lines[1], Gama.v, 12]], 'too little from the start: what was offered is taken');
  assert.deepEqual((await see(Alfa, a)).share, { qty: 5, unit_price: 950 }); assert.equal((await see(Gama, a, 1)).share.unit_price, 1000);
});

test('package bids: several items together for less, and the cheapest combination wins', async () => {
  const a = await auction({ kind: 'package' }, { lines: 3, prices: [[Alfa, [1000, 1000, 1000]], [Beta, [1100, 900, 1000]], [Gama, [1200, 1000, 900]]] }), [x, y, z] = a.items;
  const q = (await raws('select l.qty::float q from rfq_lines l where l.rfq_id = $1 order by l.item_no', [a.r.id])).map((v) => v.q), pack = (f, items, amount, sure = false) => call(f.u, 'sp_package', a.id, items, amount, sure);
  const best = 1000 * q[0] + 900 * q[1] + 900 * q[2], own = 1000 * (q[0] + q[1]);
  assert.deepEqual(await pack(Alfa, [x], 5), { state: 'no', why: 'few' });
  assert.deepEqual(await pack(Alfa, [x, y], own), { state: 'no', why: 'package', max: own - 0.01 });
  assert.equal((await pack(Alfa, [x, y], own / 2)).state, 'ask');
  await assert.rejects(pack(Delta, [x, y], 1), /not found/);
  const win = 1000 * q[0] + 900 * q[1] - 300; // 300 below the two best single prices
  assert.equal((await pack(Alfa, [y, x], win - 100)).state, 'ok'); assert.equal((await pack(Alfa, [x, y], win)).state, 'ok', 'a new price for the same items replaces the old one');
  assert.equal((await pack(Beta, [x, y, z], 1100 * q[0] + 900 * q[1] + 1000 * q[2] - 10)).state, 'ok'); assert.equal((await pack(Gama, [y, z], 1000 * q[1] + 900 * q[2] - 5)).state, 'ok');
  assert.equal((await pack(Gama, [y, z], null)).state, 'ok', 'taken out again');
  const mine = await call(Alfa.u, 'sp_auction', a.r.id); assert.equal(mine.packages.length, 1); assert.equal(mine.packages[0].amount, win);
  const shut = await board(a); assert.equal(shut.packages.length, 2); assert.ok(shut.packages.every((p) => p.amount === undefined && p.items === undefined), 'closed until the end');
  await finish(a);
  assert.deepEqual((await wins(a.r.id)).map((w) => w[1]).sort(), [Alfa.v, Alfa.v, Gama.v].sort());
  const items = await raws('select winner_id, win_score::float s, pay::float from rfq_auction_items where auction_id = $1 order by no', [a.id]);
  assert.ok(Math.abs(items.reduce((t, i) => t + i.s, 0) - (best - 300)) < 0.01); assert.equal(items[0].pay + items[1].pay, win); assert.equal(items[2].pay, null);
  const paid = await raw('select sum(q.unit_price * l.qty)::float s from rfq_quotes q join rfq_lines l on l.id = q.rfq_line_id join rfq_auction_lines al on al.rfq_line_id = l.id and al.auction_id = $2 where q.vendor_id = $1 and al.item_id = any($3) and q.round = (select result_round from rfq_auctions where id = $2)', [Alfa.v, a.id, [x, y]]);
  assert.ok(Math.abs(paid.s - win) < 0.01, 'the unit prices of the order make up the package price');
  assert.deepEqual((await board(a)).packages.map((p) => p.won), [true, false]);
  const r1 = await quoted(await rfq({ sealed: false, lines: 1 }), [Alfa.u, Alfa.v, [10]]); await assert.rejects(call(boss, 'rfq_auction_save', r1.id, '{"kind":"package"}'), /2 to 12/);
});

test('package bids: the combination found is never dearer than any other', async () => {
  const a = await auction({ kind: 'package' }, { lines: 5, prices: [[Alfa, [100, 100, 100, 100, 100]], [Beta, [110, 90, 105, 95, 100]], [Gama, [95, 105, 100, 110, 90]]] }), it = a.items;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const f of all) for (let n = 0; n < 6; n++) {
    const pickd = it.filter(() => rnd() < 0.5); if (pickd.length < 2) continue;
    const own = Number((await raw('select sum(amount) s from rfq_standing($1) where vendor_id = $2 and item_id = any($3)', [a.id, f.v, pickd])).s);
    await call(f.u, 'sp_package', a.id, pickd, Math.round(own * (0.82 + rnd() * 0.17)), true);
  }
  const singles = await raws('select item_id, score::float s from rfq_standing($1) where place = 1', [a.id]), packs = await raws('select items, score::float s from rfq_package_bids where auction_id = $1 and removed_at is null', [a.id]);
  const options = [...singles.map((s) => [1 << it.indexOf(s.item_id), s.s]), ...packs.map((p) => [p.items.reduce((m, i) => m | (1 << it.indexOf(i)), 0), p.s])];
  const cheapest = (m) => m === 31 ? 0 : Math.min(...options.filter(([o]) => !(o & m) && o & (~m & -~m)).map(([o, s]) => s + cheapest(m | o)));
  const found = await raw('select sum(score)::float s, count(*)::int n from rfq_package_solve($1)', [a.id]);
  assert.equal(found.n, 5); assert.ok(packs.length > 5); assert.ok(Math.abs(found.s - cheapest(0)) < 0.01, `${found.s} ${cheapest(0)}`);
});

test('sale: the highest price wins, nothing is ordered from it, and the result goes to the register of sales', async () => {
  const a = await auction({ kind: 'sale', items: [{ name: 'Scrap', start: 30500, target: 33000 }], step: 2 }), [item] = a.items;
  let s = await see(Gama, a); assert.deepEqual([s.lead, s.best, s.start], [true, 32000, 32000], 'the highest first price leads');
  assert.equal((await see(Alfa, a)).start, undefined, '30,000 is below the lowest price'); assert.equal((await see(Alfa, a)).max, 32640);
  assert.deepEqual(await bid(Alfa, item, 32100), { state: 'no', why: 'lead_up', max: 32640 });
  assert.equal((await bid(Alfa, item, 50000)).state, 'ask');
  assert.equal((await bid(Alfa, item, 33000)).state, 'ok'); assert.equal((await see(Alfa, a)).target_met, true); assert.equal((await see(Gama, a)).lead, false);
  await act(a, 'level', { level: 2 }); assert.deepEqual(await bid(Gama, item, 33100), { state: 'no', why: 'lead_up' }); assert.equal((await see(Gama, a)).max, undefined);
  assert.equal((await bid(Gama, item, 34000)).state, 'ok');
  await finish(a); assert.deepEqual(await winner(a), { v: Gama.v, p: 34000 });
  assert.deepEqual(await wonBy(a.r.id), []); await assert.rejects(award(a.r.id), /No auction of this RFQ has a result/);
  await assert.rejects(as(boss, 'insert into rfq_awards(rfq_line_id, vendor_id, qty) values ($1, $2, 1)', [a.r.lines[0], Gama.v]), /was a sale/);
  await assert.rejects(call(foreign, 'rfq_sale_record', a.id), /not found/);
  assert.equal(await call(buyer, 'rfq_sale_record', a.id), 1); await assert.rejects(call(buyer, 'rfq_sale_record', a.id), /already in the register/);
  const rec = await raw('select buyer_id, material, notes from scrap_sales where notes like $1', [(await raw('select number from rfq_auctions where id = $1', [a.id])).number + '%']);
  assert.equal(rec.buyer_id, Gama.v); assert.match(rec.notes, /34000\.00/);
  const facts = (await as(boss, 'select * from rfq_auction_facts(null, $1)', [[a.r.id]]))[0]; assert.deepEqual([Number(facts.value), facts.first_price], [34000, null], 'a sale is no saving');
  await as(boss, `update rfq set status = 'closed' where id = $1`, [a.r.id]).catch((e) => assert.doesNotMatch(e.message, /binding/));
});
