// Joint ventures and insurance damages (0165): what a partner owes, when silence is a yes, what the insurer should pay and by when he has to know.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const V = await import('../src/lib/ventures.ts'), D = await import('../src/lib/damages.ts');
const today = '2026-12-25';
const venture = (x = {}) => ({ id: 'v', project_id: 'p', name: 'Bridge JV', form: 'joint', currency: 'USD', signed_on: '2025-04-01', call_days: 15, late_pct: 12, both_over: 250000, both_for: null, quiet_days: 14, split_rule: 'an arbitrator', owner_id: null, closed_on: null, note: null, ...x });
const we = { id: 'a', venture_id: 'v', sort: 1, name: 'We', share: 60, ours: true, lead: true, does: null, person: null, contact: null }, they = { ...we, id: 'b', sort: 2, name: 'Partner B', share: 40, ours: false, lead: false }, both = [they, we];
const call = { id: 'c', venture_id: 'v', number: 'NC-1', asked_on: '2026-12-01', due_on: '2026-12-16', amount: 1000, why: 'Steel' }, parts = [{ call_id: 'c', partner_id: 'a', amount: 600 }, { call_id: 'c', partner_id: 'b', amount: 400 }];
let n = 0; const move = (partner_id, on_day, amount, x = {}) => ({ id: `m${String(++n).padStart(3, '0')}`, venture_id: 'v', partner_id, on_day, kind: 'cash', amount, call_id: null, what: null, agreed_on: null, created_by: null, ...x });

test('a late payment costs interest day by day on what was still open', () => {
  assert.equal(V.interestOf(400, '2026-12-16', [], 12, today), Math.round(400 * 9 * 12 / 365) / 100);
  assert.equal(V.interestOf(36500, '2026-12-01', [{ on_day: '2026-12-11', amount: 18250 }], 10, '2026-12-21'), 150, 'ten days on everything, ten days on the half');
  assert.equal(V.interestOf(400, '2026-12-16', [{ on_day: '2026-12-10', amount: 400 }], 12, today), 0, 'paid before the day'); assert.equal(V.interestOf(400, '2026-12-16', [], null, today), 0, 'the agreement knows no interest');
});

test('a call is late as soon as one share is', () => {
  const s = V.sharesOf(call, both, parts, [move('a', '2026-12-14', 600, { call_id: 'c' }), move('b', '2026-12-16', 240, { call_id: 'c' })], 12, today);
  assert.deepEqual(s.map((x) => [x.p.id, x.paid, x.open, x.late, x.lastOn]), [['b', 240, 160, 9, '2026-12-16'], ['a', 600, 0, 0, '2026-12-14']]);
  assert.equal(V.callState(s), 'late'); assert.equal(V.callState(V.sharesOf(call, both, parts, [], 12, '2026-12-16')), 'open', 'the last day is still in time'); assert.equal(V.callState(s.filter((x) => !x.open)), 'paid');
});

test('money counts at once, a machine only when the others accepted it, and money taken out counts against its partner', () => {
  const moves = [move('a', '2026-01-10', 500), move('a', '2026-01-31', 300, { kind: 'machine' }), move('b', '2026-01-10', 200), move('b', '2026-02-28', 200, { kind: 'people', agreed_on: '2026-03-15' }), move('a', '2026-06-01', 100, { kind: 'out' })];
  const a = V.accountOf(venture(), both, moves, [], [], today);
  assert.deepEqual(a.rows.map((r) => [r.p.id, r.cash, r.given, r.out, r.waiting, r.net, r.should, r.diff]), [['a', 500, 0, 100, 300, 400, 480, -80], ['b', 200, 200, 0, 0, 400, 320, 80]]);
  assert.equal(a.total, 800); assert.deepEqual(a.level.map((l) => [l.from.id, l.to.id, l.amount]), [['a', 'b', 80]]);
  assert.deepEqual(V.levelOf([{ p: we, diff: -100 }, { p: they, diff: 70 }, { p: { ...they, id: 'c' }, diff: 30 }]).map((l) => [l.from.id, l.to.id, l.amount]), [['a', 'b', 70], ['a', 'c', 30]]);
  assert.deepEqual(V.accountOf(venture(), both, [], [], [], today).level, []);
});

test('the need of a project is its deepest point, not the sum at the end', () => {
  const item = (plan_on, amount, x = {}) => ({ item: plan_on, kind: 'orders', project_id: 'p', who: null, ref: null, currency: 'USD', amount, due_on: plan_on, usual_on: plan_on, plan_on, moved: false, held: false, sure: 'known', note: null, ...x });
  const need = V.needOf([item('2027-01-05', -400), item('2027-01-10', 100), item('2027-01-20', -500), item('2027-02-01', 900), item('2027-01-08', -999, { held: true }), item('2027-01-08', -999, { project_id: 'q' }), item('2027-01-08', -999, { currency: 'TRY' }), item('2027-06-01', -999)], 'p', 'USD', '2027-02-23');
  assert.deepEqual(need, { coming: 1000, going: 900, short: 800, on: '2027-01-05', low: '2027-01-20' });
  assert.deepEqual([812345, 87123, 1250000, 0].map(V.roundUp), [815000, 87500, 1250000, 0], 'an amount somebody would ask for');
});

test('what an agreement leaves open is said, and what needs every partner is known', () => {
  assert.deepEqual(V.gapsOf(venture()), []); assert.equal(V.gapsOf(venture({ late_pct: null, both_over: null, both_for: null, quiet_days: null, split_rule: null })).length, 4);
  assert.deepEqual([V.needsAll(venture(), 250000), V.needsAll(venture(), 249999), V.needsAll(venture(), null), V.needsAll(venture({ both_over: null }), 9e9)], [true, false, false, false]);
});

test('a question says who has to move, until when it can wait, and when silence became a yes', () => {
  const m = { id: 't', venture_id: 'v', number: 'OK-1', title: 'Second rig', why: null, amount: 600000, asked_on: '2026-12-08', needed_on: '2026-12-20', state: 'open', settled_on: null, result: null, created_by: null }, vote = (partner_id, v, x = {}) => ({ matter_id: 't', partner_id, vote: v, on_day: '2026-12-09', silent: false, person: null, note: null, ...x });
  const a = V.askedOf(m, venture(), both, [vote('a', 'yes')], today);
  assert.deepEqual([a.waits.map((p) => p.id), a.quiet, a.quietIn, a.days, a.late, a.age], [['b'], '2026-12-22', -3, -5, true, 17]); assert.match(V.nextOf(a), /No answer from Partner B/);
  assert.match(V.nextOf(V.askedOf(m, venture({ quiet_days: null }), both, [vote('b', 'yes')], today)), /Our own answer/); assert.match(V.nextOf(V.askedOf(m, venture({ quiet_days: 30 }), both, [], today)), /Waits for the answer of We, Partner B/);
  assert.match(V.nextOf(V.askedOf(m, venture(), both, [vote('b', 'no')], today)), /Partner B said no/); assert.match(V.nextOf(V.askedOf(m, venture(), both, [vote('a', 'yes'), vote('b', 'yes')], today)), /Every partner has answered/);
  const done = V.askedOf({ ...m, state: 'agreed', settled_on: '2026-12-18' }, venture(), both, [], today); assert.deepEqual([done.waits, done.quiet, done.days, done.late, done.age], [[], null, null, false, 10]);
});

test('a statement that was sent does not change when something is accepted later', () => {
  const moves = [move('b', '2026-10-05', 100), move('b', '2026-10-31', 50, { kind: 'people', agreed_on: '2026-12-03', what: 'Staff' }), move('b', '2026-11-20', 70), move('b', '2026-11-30', 30, { kind: 'machine' })];
  const nov = V.statementOf(they, venture(), moves, [call], parts, '2026-11', today), dec = V.statementOf(they, venture(), moves, [call], parts, '2026-12', today);
  assert.deepEqual([nov.opening, nov.lines.map((l) => l.amount), nov.closing, nov.waiting.map((m) => m.amount), nov.calls.length], [100, [70], 170, [50, 30], 0]);
  assert.deepEqual([dec.opening, dec.lines.map((l) => [l.on, l.amount, l.run]), dec.closing, dec.waiting.length], [170, [['2026-12-03', 50, 220]], 220, 1]); assert.deepEqual(dec.calls.map(({ c, s }) => [c.number, s.open, s.late]), [['NC-1', 400, 9]]);
  assert.deepEqual(V.monthsBack('2026-02-10', 4), ['2026-02', '2026-01', '2025-12', '2025-11']);
});

// ───────────── Damages ─────────────
const terms = (x = {}) => ({ covers: ['works'], tell_days: 5, excess: null, excess_pct: null, lapse_months: 24, tell_who: null, ...x }), policy = (x = {}) => ({ id: 'y', title: 'All risks', issuer: null, ref_no: null, project_id: 'p', issued_on: '2026-01-01', expires_on: '2026-12-31', status: 'active', currency: 'TRY', owner_id: null, terms: terms(), ...x });
const damage = (x = {}) => ({ id: 'd', project_id: 'p', number: 'HS-1', kind: 'works', on_day: '2026-12-18', place: null, what: 'Bent formwork', guess: 1000, currency: 'TRY', source: null, paper_id: 'y', tell_by: '2026-12-23', told_on: null, file_no: null, expert: null, expert_on: null, claimed: null, offered: null, paid: 0, lapses_on: '2028-12-18', state: 'new', closed_on: null, owner_id: null, created_by: null, ...x });
const look = (d, papers = [], steps = [], p = policy()) => D.lookAt(d, new Map([[p.id, p]]), papers, steps, today);

test('we carry the higher of amount and percentage; an amount in another currency is not guessed', () => {
  assert.deepEqual([D.carryOf(terms({ excess: 250, excess_pct: 10 }), 'TRY', 1000, 'TRY'), D.carryOf(terms({ excess: 250, excess_pct: 10 }), 'TRY', 9000, 'TRY'), D.carryOf(terms({ excess: 250 }), 'TRY', 1000, 'USD'), D.carryOf(terms({ excess_pct: 10 }), 'TRY', 1000, 'USD'), D.carryOf(null, null, 1000, 'USD')], [250, 900, null, 100, 0]);
  const p = policy({ terms: terms({ excess: 250 }) }), m = D.moneyOf(damage({ claimed: 1200, offered: 700 }), p); assert.deepEqual(m, { basis: 1200, carry: 250, expect: 950, short: 250 });
  assert.equal(D.tooSmall(damage({ guess: 200 }), p), true); assert.equal(D.tooSmall(damage({ guess: 251 }), p), false); assert.equal(D.tooSmall(damage({ guess: null }), p), false, 'nobody knows yet'); assert.equal(D.tooSmall(damage({ guess: 200, currency: 'USD' }), p), false);
});

test('each file says its next step, and what is late stands first', () => {
  const late = look(damage()), told = look(damage({ state: 'told', told_on: '2026-12-20' }), [{ id: 'q', damage_id: 'd', sort: 1, what: 'Photos', got_on: null }], [{ damage_id: 'd', on_day: '2026-12-20', kind: 'told' }, { damage_id: 'd', on_day: '2026-12-24', kind: 'note' }]);
  assert.deepEqual([late.next, late.days, late.late, told.next, told.days, told.missing.length], ['tell', -2, true, 'papers', 5, 1]); assert.match(D.nextText(late), /ended 2 days ago/); assert.match(D.nextText(told), /1 paper is missing/);
  assert.deepEqual(['told', 'claimed', 'offered', 'refused'].map((state) => look(damage({ state, told_on: '2026-12-20', offered: state === 'offered' ? 1000 : null })).next), ['claim', 'wait', 'offer', 'refused']); assert.equal(look(damage({ state: 'paid', closed_on: today })).next, 'closed');
  assert.match(D.nextText(look(damage({ state: 'offered', offered: 400 }))), /lower than the policy promises/); assert.match(D.nextText(look(damage({ state: 'offered', offered: 1000 }))), /Accept the offer/);
  assert.deepEqual([told, look(damage({ tell_by: '2026-12-29' })), late].sort(D.byUrgency).map((l) => l.next + l.days), ['tell-2', 'tell4', 'papers5']);
});

test('the policy of the project comes before that of the company, and only one that was in force on the day', () => {
  const own = policy(), whole = policy({ id: 'w', project_id: null, terms: terms({ covers: ['works', 'third'] }) }), old = policy({ id: 'o', issued_on: '2025-01-01', expires_on: '2025-12-31', status: 'renewed' }), gone = policy({ id: 'g', status: 'cancelled', terms: terms({ covers: ['fire'] }) }), all = [whole, old, own, gone];
  assert.deepEqual([D.policyFor(all, 'p', 'works', today)?.id, D.policyFor(all, 'q', 'works', today)?.id, D.policyFor(all, 'p', 'works', '2025-06-01')?.id, D.policyFor(all, 'p', 'fire', today), D.policyFor(all, 'p', 'works', '2027-02-01')], ['y', 'w', 'o', null, null]);
  assert.deepEqual(D.openRisks(all, 'p', today), ['machine', 'theft', 'fire', 'water', 'person', 'cargo']);
  for (const k of D.DAMAGE_KINDS) assert.ok(D.papersFor(k).length >= 3 && new Set(D.papersFor(k)).size === D.papersFor(k).length, k);
});
