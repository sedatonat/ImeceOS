import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const B = await import('../src/lib/auction-board.ts'), { outText, standing } = await import('../src/lib/auction.ts');

const t0 = Date.parse('2027-01-02T12:00:00Z'), at = (s) => new Date(t0 + s * 1000).toISOString();
const firm = (v, x = {}) => ({ vendor: v, name: `Firm ${v}`, rate: 1, weight: 1, state: 'in', inside: false, people: 1, ...x });
const bid = (id, v, score, s, x = {}) => ({ id, item: 'i', vendor: v, at: at(s), stage: 1, amount: score, score, by: id <= 3 ? 'start' : 'firm', ...x });
const log = (id, what, s, x = {}) => ({ id, at: at(s), what, data: {}, ...x });
const board = (x = {}) => ({
  auction: { id: 'a', kind: 'english_rank', status: 'live', round: 1, currency: 'EUR', starts_at: at(0), interval_s: 60, ...x.auction }, engine: 'english', phase: 'live', now: at(100), left: 60, hidden: false, mine: true, manager: 'M',
  items: [{ id: 'i', no: 1, name: 'Valves', lines: ['l'], first_best: 100, target: 80 }], firms: [firm('a'), firm('b'), firm('c')], bids: [bid(1, 'a', 100, 0), bid(2, 'b', 110, 0), bid(3, 'c', 120, 0)], strikes: [], log: [], ...x, ...(x.auction ? { auction: { id: 'a', kind: 'english_rank', status: 'live', round: 1, currency: 'EUR', starts_at: at(0), interval_s: 60, ...x.auction } } : {}),
});

test('a firm keeps its colour: the first eight by RFQ price get one, the rest share a grey', () => {
  const firms = Array.from({ length: 10 }, (_, n) => firm(`v${n}`)), bids = firms.map((f, n) => bid(1, f.vendor, 200 - n, 0)), c = B.colours({ firms, bids });
  assert.equal(new Set([...c.values()]).size, 9); assert.equal(c.get('v9'), B.colours({ firms: [...firms].reverse(), bids }).get('v9'), 'the order of the rows does not matter'); assert.equal(c.get('v0'), c.get('v1')); assert.notEqual(c.get('v9'), c.get('v8'));
});

test('only what is new is added, and a new round or opened prices ask for everything again', () => {
  const a = board({ log: [log(1, 'started', 0)] }), b = board({ bids: [bid(3, 'c', 120, 0), bid(4, 'b', 95, 9)], log: [log(1, 'started', 0), log(2, 'paused', 12)] }), m = B.merge(a, b);
  assert.deepEqual([m.bids.map((x) => x.id), m.log.map((x) => x.id)], [[1, 2, 3, 4], [1, 2]]); assert.equal(B.merge(m, board({ bids: [] })).bids, m.bids, 'nothing new keeps the same list');
  assert.equal(B.stale(a, b), false); for (const x of [{ hidden: true }, { auction: { round: 2 } }, { auction: { status: 'ended' } }]) assert.equal(B.stale(a, board(x)), true, JSON.stringify(x));
});

test('every bid carries the place it brought; struck bids and firms that are out leave the order from that moment on', () => {
  const g = [log(1, 'struck', 25, { vendor: 'b', item: 'i', data: { bid: 4 } }), log(2, 'out', 35, { vendor: 'a' }), log(3, 'back', 45, { vendor: 'a' })];
  const m = B.moves({ bids: [...board().bids, bid(4, 'b', 90, 10), bid(5, 'c', 95, 20), bid(6, 'c', 92, 30), bid(7, 'b', 100, 40), bid(8, 'b', 100, 50, { score: 100 }), bid(9, 'c', undefined, 60)], log: g });
  assert.deepEqual(m.map((x) => x.place), [1, 2, 3, 1, 2, 1, 2, 3, undefined]);
  assert.deepEqual(B.moves({ bids: [bid(1, 'a', 120, 0), bid(2, 'b', 100, 0), bid(3, 'c', 110, 0)], log: [] }).map((x) => x.place), [3, 1, 2], 'the RFQ prices are placed among each other');
  assert.equal(m[6].before, 110, 'after a strike the price before counts again'); assert.equal(m[7].place, 3, 'of two equal prices the earlier one is ahead');
});

test('the figures on top', () => {
  const b = board({ firms: [firm('a', { items: { i: { score: 90, place: 1 } } }), firm('b', { items: { i: { score: 95, place: 2 } } })], bids: [bid(1, 'a', 100, 0), bid(4, 'a', 90, 5)] });
  assert.deepEqual(B.sums(b, b.items), { best: 90, first: 100, target: 80, saved: 10, bids: 1, priced: 1 });
  assert.deepEqual(B.sums({ ...b, engine: 'dutch' }, b.items), { best: null, first: null, target: 80, saved: null, bids: 1, priced: 0 }, 'a clock has no best price before somebody takes it');
  const two = [...b.items, { id: 'j', no: 2, name: 'Pipes', lines: [] }]; assert.deepEqual([B.sums(b, two).target, B.sums(b, two).priced], [null, 1], 'no total target when one item has none');
  assert.deepEqual(B.order({ firms: [firm('x', { state: 'out', items: { i: { place: 1 } } }), firm('y'), firm('z', { items: { i: { place: 2 } } })] }, 'i').map((f) => f.vendor), ['z', 'y', 'x']);
});

test('the clock of a Dutch or Japanese auction stands still in a pause', () => {
  const g = [log(1, 'paused', 90), log(2, 'resumed', 120)], i = { id: 'i', start: 1000, step: 50, k: 3 }, rel = (l) => l.map(([t, v]) => [t - t0 / 1000, v]);
  assert.deepEqual(rel(B.clockLine(board({ engine: 'dutch', log: g }), i)), [[0, 1000], [60, 1050], [150, 1100], [210, 1150]]);
  assert.deepEqual(rel(B.clockLine(board({ engine: 'japanese', log: g }), i)), [[0, 1000], [60, 950], [150, 900]]);
});

test('the list of events names the firm, the price and the place, newest first', () => {
  const b = board({ bids: [...board().bids, bid(4, 'b', 90, 10), bid(5, 'c', undefined, 20), bid(6, 'a', 85, 30, { by: 'auto' })], log: [log(1, 'started', 0), log(2, 'paused', 15, { who: 'Ada', data: { note: 'Line cut' } }), log(3, 'won', 40), log(4, 'level', 41, { who: 'Ada', data: { to: 7 } })] }), h = B.happened(b, B.moves(b));
  assert.deepEqual(h.map((x) => x.key), ['l4', 'b6', 'b5', 'l2', 'b4', 'l1']); assert.match(h[1].text, /^Firm a gave 85(\.00)? €, place 1 · by the system$/); assert.equal(h[2].text, 'Firm c put in a closed price'); assert.equal(h[3].text, 'Ada paused the auction: Line cut'); assert.equal(h[3].tone, 'warn');
  const of = (kind, what, data) => B.happened(board({ auction: { kind }, bids: [], log: [log(1, what, 1, { vendor: 'a', who: 'Ada', data })] }), [])[0].text;
  assert.equal(of('two_envelope', 'round_over', { round: 1 }), 'The time for closed prices is over'); assert.equal(of('sealed_rounds', 'round_over', { round: 1 }), 'Round 1 is over'); assert.equal(of('english_rank', 'out', { why: 'round' }), 'Firm a does not go on to the next round');
});

test('the report sums up each firm and tells where the company stepped in', () => {
  const b = board({ items: [{ id: 'i', no: 1, name: 'Valves', lines: [], winner: 'b' }, { id: 'j', no: 2, name: 'Pipes', lines: [] }], firms: [firm('a', { state: 'out' }), firm('b'), firm('c')], bids: [bid(1, 'a', 100, 0), bid(2, 'b', 110, 0), bid(3, 'b', 50, 0, { item: 'j' }), bid(4, 'b', 90, 10), bid(5, 'b', 9, 20), bid(6, 'b', 40, 30, { item: 'j', by: 'buyer', note: 'By phone' })], strikes: [{ bid: 5, accepted: true }],
    log: [log(1, 'started', 0), log(2, 'level', 5, { who: 'Ada', data: { to: 3 } }), log(3, 'extended', 6, { data: { seconds: 180 } }), log(4, 'out', 9, { vendor: 'a', who: 'Ada', data: { note: 'Late' } })] });
  assert.deepEqual(B.firmSums(b).map((x) => [x.firm.vendor, x.bids, x.first, x.last, x.won]), [['b', 3, 160, 130, 1], ['c', 0, null, null, 0], ['a', 0, 100, 100, 0]], 'a struck bid does not count as the last price');
  assert.deepEqual(B.steppedIn(B.happened(b, B.moves(b))).map((x) => x.what), ['level', 'out'], 'oldest first, without what the clock did');
  const rows = B.sheet(b, () => 'T'); assert.equal(rows.length, 7); assert.deepEqual(rows[1].slice(0, 5), ['RFQ', 'Valves', 'Firm a', 1, 100]); assert.deepEqual([rows[5][7], rows[6][6], rows[6][7]], ['Struck out', 'The buyer', 'By phone']);
});

test('a struck bid is not drawn, and a firm that is out is faint', () => {
  const b = board({ firms: [firm('a'), firm('b', { state: 'out' })], bids: [bid(1, 'a', 100, 0), bid(2, 'b', 110, 0), bid(4, 'a', 9, 5)], strikes: [{ bid: 4, accepted: true }, { bid: 1, accepted: false }] }), l = B.lines(b, 'i', B.colours(b));
  assert.deepEqual(l.map((x) => [x.key, x.points.length, x.faint]), [['a', 1, false], ['b', 1, true]]);
});

test('the advised kind follows the prices of the RFQ', () => {
  const k = (totals, tech = false) => B.advise(totals.map((total, n) => ({ vendor: `v${n}`, total })), tech).kind;
  assert.equal(k([100, 102, 105]), 'english_rank'); assert.equal(k([100, 120, 130]), 'sealed'); assert.equal(k([100, 101]), 'sealed'); assert.equal(k([100, null, null]), 'sealed'); assert.equal(k([100, 102, 105], true), 'two_envelope');
});

test('a firm reads why it is out, and a closed price is not taken for a missing one', () => {
  assert.equal(outText('technical'), 'Your offer did not pass the technical evaluation.'); assert.equal(outText('round'), 'Your firm was not chosen for the next round.'); assert.equal(outText('Late papers'), 'Late papers'); assert.match(outText(), /no longer takes part/);
  const live = { state: 'in', level: 2, kind: 'sealed_rounds', engine: 'sealed', phase: 'between', items: [], rules: {} };
  assert.match(standing(live, { id: 'i' }).text + standing(live, { id: 'i' }).big, /No price yet/); assert.doesNotMatch(standing(live, { id: 'i', bids: [{ id: 1 }], place: 2 }).big, /No price yet/);
});

test('in a sale the highest price comes first', () => {
  const m = B.moves({ auction: { kind: 'sale' }, bids: [bid(1, 'a', 100, 0), bid(2, 'b', 110, 0), bid(3, 'c', 120, 0), bid(4, 'a', 125, 10), bid(5, 'b', 122, 20)], log: [] });
  assert.deepEqual(m.map((x) => x.place), [3, 2, 1, 1, 2]);
});

test('a shared quantity has several winners, a single one is the winner of the item', () => {
  assert.deepEqual(B.winnersOf({ id: 'i', winner: 'a', shares: [{ vendor: 'a', qty: 12, price: 5, unit: 5 }, { vendor: 'c', qty: 8, price: 5, unit: 5 }] }), ['a', 'c']);
  assert.deepEqual([B.winnersOf({ id: 'i', winner: 'b' }), B.winnersOf({ id: 'i' })], [['b'], []]);
});
