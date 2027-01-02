import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const A = await import('../src/lib/auction-links.ts'), P = await import('../src/lib/procurement.ts'), { KINDS } = await import('../src/lib/auction.ts');

const today = '2027-01-04', fact = (id, x = {}) => ({ id, rfq_id: `r-${id}`, rfq: `RFQ-${id}`, title: `Valves ${id}`, rfq_status: 'open', project_id: null, category: 'VLV', number: `EA-${id}`, kind: 'english_rank', phase: 'ended', starts_at: '2027-01-03T10:00:00Z', ended_at: '2027-01-03T10:30:00Z', given_up: false, decided: true, manager: 'm', manager_name: 'M', firms: 5, accepted: 4, bidding: 3, winners: ['a'], currency: 'USD', usd: 1, value: 90, first_price: 100, last_price: 90, place: null, won: null, ...x });
const line = (id, x = {}) => ({ id, mr_id: 'mr1', mr: 'MR-1', station: 'rfq', rfq: 'RFQ-1', buyer: 'B', buyer_id: 'b', usd: 10, ros: '2027-03-01', slack: 5, risk: false, description: id, qty: 1, unit: 'EA', job: 'j', vendor: null, late: false, ...x });

test('on the flow board what stands in an auction leaves "Out for quotes", everything else stays where it was', () => {
  const lines = [line('a'), line('b', { rfq: 'RFQ-2' }), line('c', { station: 'ordered', rfq: 'RFQ-1' }), line('d', { rfq: null })];
  assert.deepEqual(P.requests(lines).map((r) => [r.station, r.lines.length]).sort(), [['ordered', 1], ['rfq', 3]], 'no auction: as before');
  const r = P.requests(lines, new Set(['RFQ-1'])), at = (s) => r.filter((x) => x.station === s).map((x) => x.lines.map((l) => l.id).sort());
  assert.deepEqual([at('auction'), at('rfq'), at('ordered')], [[['a']], [['b', 'd']], [['c']]], 'an order of the same RFQ is not pulled back'); assert.equal(new Set(r.map((x) => x.id)).size, r.length);
  assert.ok(r.every((x) => P.FLOW.includes(x.station))); assert.equal(P.stageName('auction'), 'In auction');
});

test('the first price is shown only where a later round changed it', () => {
  const q = (price, round, x = {}) => ({ line: 'l', vendor: 'v', price, lead: null, compliant: true, round, ...x });
  assert.equal(P.firstOf([q(100, 1), q(90, 3), q(95, 2)], 'l', 'v'), 100); assert.equal(P.firstOf([q(100, 1)], 'l', 'v'), null); assert.equal(P.firstOf([q(100, 1), q(100, 2)], 'l', 'v'), null);
  assert.equal(P.firstOf([q(null, 1), q(80, 2)], 'l', 'v'), null, 'a hidden price never becomes the first one'); assert.equal(P.firstOf([q(100, 1), q(90, 2, { vendor: 'w' })], 'l', 'v'), null);
});

test('what needs eyes comes first: running, next to start, result without an award, waiting for a permission', () => {
  const list = [fact('wait', { phase: 'waiting', decided: false }), fact('late', { phase: 'soon', starts_at: '2027-01-06T08:00:00Z', decided: false }), fact('award'), fact('done', { rfq_status: 'awarded' }), fact('next', { phase: 'soon', starts_at: '2027-01-04T08:00:00Z', decided: false }), fact('live', { phase: 'live', decided: false }), fact('nobody', { decided: false }), fact('up', { given_up: true }), fact('draft', { phase: 'draft', decided: false })];
  assert.deepEqual(A.agenda(list).map((a) => a.id), ['live', 'next', 'late', 'award', 'wait']); assert.deepEqual(list.filter(A.inAuction).map((a) => a.id), ['late', 'award', 'next', 'live']);
  const say = (x) => A.auctionState(fact('x', x), today), texts = ['draft', 'waiting', 'live', 'paused', 'closing', 'between', 'cancelled'].map((phase) => say({ phase }).text);
  assert.equal(new Set(texts).size, 7); assert.match(say({ phase: 'soon', starts_at: '2027-01-04T08:00:00Z' }).text, /^Today at 11:00$/, 'Istanbul time'); assert.doesNotMatch(say({ phase: 'soon', starts_at: '2027-01-06T08:00:00Z' }).text, /Today/);
  assert.deepEqual([say({}), say({ rfq_status: 'awarded' }), say({ decided: false }), say({ given_up: true })].map((s) => s.text), ['The award is missing', 'Decided', 'Nobody won', 'Result given up']);
});

test('the gain compares the same items before and after, in one currency, and leaves out what was given up', () => {
  const g = A.gainOf([fact('1'), fact('2', { currency: 'EUR', usd: 2, first_price: 50, last_price: 40, bidding: 5 }), fact('3', { given_up: true, last_price: 1 }), fact('4', { phase: 'live', last_price: null }), fact('5', { first_price: null, bidding: 1 })]);
  assert.deepEqual([g.n, g.before, g.after, Math.round(g.pct * 10) / 10, g.firms], [3, 200, 170, 15, 3]); assert.equal(A.gainOf([]).pct, null); assert.equal(A.gainOf([fact('1', { usd: null })]).pct, null, 'no exchange rate, no number');
  assert.deepEqual(A.gainByKind([fact('1'), fact('2', { kind: 'dutch', last_price: 60 }), fact('3', { kind: 'japanese', decided: false })]).map((x) => [x.kind, x.n]), [['dutch', 1], ['english_rank', 1]]);
});

test('each group of the category matrix gets a type that exists, and the small ones get none', () => {
  const ids = KINDS.map((k) => k.key); for (const f of Object.values(A.FITS)) { assert.ok(f.kind === null || ids.includes(f.kind), f.kind); assert.ok(f.why.length > 20); }
  assert.equal(A.FITS.bottleneck.kind, null);
});

test('how a firm answers, in words', () => {
  assert.equal(A.quoteRate(undefined), null); assert.equal(A.quoteRate({ asked: 0, quoted: 0 }), null); assert.equal(A.quoteRate({ asked: 4, quoted: 3 }), 75);
  assert.deepEqual([null, 0.4, 1, 20, 47.6, 72].map(A.answerTime), ['—', 'under an hour', '1 hour', '20 hours', '2 days', '3 days']);
});

test('a buyer sees the own auctions, unread messages and silent firms, and nothing of a colleague', () => {
  const now = Date.parse('2027-01-04T07:00:00Z'), work = (id, x = {}) => ({ rfq_id: id, number: id, title: id, status: 'open', project_id: null, buyer: 'm', closes_at: '2027-01-05T07:00:00Z', asked: 5, inside: 3, quoted: 2, silent: 2, unread: 0, ...x });
  const jobs = A.deskJobs('m', [fact('1'), fact('2', { manager: 'x' }), fact('3', { phase: 'soon', starts_at: '2027-01-09T08:00:00Z', decided: false })], [work('a', { unread: 1 }), work('b', { buyer: 'x', unread: 3 }), work('c', { closes_at: '2027-01-03T07:00:00Z' }), work('d', { silent: 1, closes_at: '2027-02-01T07:00:00Z' })], today, now);
  assert.deepEqual(jobs.map((j) => [j.kind, j.id, j.urgent]), [['auction', '3', false], ['auction', '1', true], ['unread', 'ma', true], ['silent', 'sa', true], ['silent', 'sd', false]]);
  assert.deepEqual(jobs.filter((j) => j.kind !== 'auction').map((j) => j.text), ['1 unread message of firms', '2 firms have not answered yet', '1 firm has not answered yet']); assert.match(jobs[1].href, /sekme=odul$/); assert.match(jobs[0].href, /sekme=ihale$/);
});

test('the prices of auctions belong to one material, newest first, and hidden prices are left out', () => {
  const p = (number, on_day, x = {}) => ({ key: 'k', rfq_id: 'r', number, on_day, price: 5, before: 6, firms: 3, ...x });
  assert.deepEqual(A.pricesOf([p('1', '2026-01-01'), p('2', '2026-05-01'), p('3', '2026-05-01', { key: 'z' }), p('4', '2026-06-01', { price: null })], 'k').map((x) => x.number), ['2', '1']);
});
