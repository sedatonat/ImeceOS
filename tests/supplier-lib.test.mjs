import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { cardNote, clock, inOrder, leftText, lower, money, news, ownPrices, portal, stageOf } = await import('../src/lib/supplier.ts');
const { checkBid, KINDS, kindOf, LEVELS, ready, refusal, ruleTexts, span } = await import('../src/lib/auction.ts');
const { trial } = await import('../src/lib/practice.ts');

const now = Date.parse('2027-01-02T12:00:00Z'), H = 36e5, at = (h) => new Date(now + h * H).toISOString();
const rfq = (x = {}) => ({ id: 'r', number: 'R-1', title: 'Valves', project: null, company: 'C', vendor: 'v', status: 'open', closes_at: at(48), by_hour: true, sent_at: at(-24), new: false, answer: null, terms_at: null, hold: null, round: 1, rounds: [], priced: null, lines: 3, unread: 0, talk: null, auction: null, result: null, ...x });
const round = (n, total, x = {}) => ({ round: n, reason: n === 1 ? 'initial' : 'price_reduction', opened_at: at(-20), due: null, sent_at: total === null ? null : at(-10), sealed: false, total, currency: 'EUR', carried: false, ...x });
const auction = (phase, x = {}) => ({ id: 'a', number: 'R-1-A1', kind: 'english_rank', engine: 'english', phase, starts_at: at(1), ends_at: at(2), accepted: true, state: 'in', items: 1, ...x });

test('an RFQ stands in the column of what the firm has done', () => {
  for (const [stage, x] of [
    [0, {}], [1, { answer: 'yes' }], [1, { priced: 2 }], [2, { answer: 'yes', rounds: [round(1, 100)] }], [2, { rounds: [round(1, null, { sent_at: at(-1), sealed: true })] }],
    [1, { round: 2, rounds: [round(1, 100), round(2, 100, { carried: true })] }], [2, { round: 2, rounds: [round(1, 100), round(2, 90)] }], [4, { answer: 'no' }], [4, { closes_at: at(-1) }], [2, { closes_at: at(-1), rounds: [round(1, 100)] }],
    [3, { auction: auction('soon'), rounds: [round(1, 100)] }], [3, { auction: auction('live') }], [4, { auction: auction('ended', { decided: true }) }], [2, { auction: auction('ended', { decided: true, given_up: true }), rounds: [round(1, 100)] }], [2, { auction: auction('live', { state: 'out' }), rounds: [round(1, 100)] }],
    [4, { result: { state: 'won' } }],
    [4, { auction: auction('ended', { decided: true, state: 'out' }), round: 2, rounds: [round(1, 100), round(2, null, { reason: 'auction' })] }], [2, { auction: auction('ended', { decided: true, given_up: true, state: 'out' }), round: 2, rounds: [round(1, 100), round(2, null, { reason: 'auction' })] }], [0, { auction: auction('ended', { given_up: true, state: 'out' }), round: 2, rounds: [round(2, null, { reason: 'auction' })] }],
    [4, { out: true, answer: 'yes' }], [4, { out: true, rounds: [round(1, 100)] }],
  ]) assert.equal(stageOf(rfq(x), now), stage, JSON.stringify(x));
});

test('the card says what is next, in one word', () => {
  const say = (x) => cardNote(rfq(x), now).text;
  assert.equal(say({}), '2 days left'); assert.equal(say({ closes_at: at(3) }), '3 hours left'); assert.equal(say({ closes_at: null }), 'No closing date');
  assert.equal(say({ auction: auction('soon', { accepted: false }) }), 'Accept the auction rules'); assert.equal(say({ auction: auction('paused') }), 'Auction paused');
  assert.equal(say({ result: { state: 'lost', place: 3, of: 5 } }), 'Place 3'); assert.equal(say({ result: { state: 'won', place: 1 } }), 'You won'); assert.equal(say({ result: { state: 'lost' } }), 'Not won');
  assert.equal(say({ auction: auction('ended', { decided: true, state: 'out' }), rounds: [round(1, 100)] }), 'Not won'); assert.equal(say({ auction: auction('ended', { decided: true, given_up: true, won: 1 }), rounds: [round(1, 100)] }), 'Being evaluated');
  assert.equal(say({ answer: 'no' }), 'You declined'); assert.equal(say({ out: true }), 'Closed by the buyer'); assert.equal(say({ round: 2, rounds: [round(1, 100), round(2, 100, { carried: true })] }), 'New price round');
  assert.equal(say({ rounds: [round(1, 100, { sealed: true })] }), 'In a closed envelope'); assert.equal(say({ closes_at: at(-1), rounds: [round(1, 100, { sealed: true })] }), 'Being evaluated');
});

test('going ones stand by their nearest day, finished ones after them with the newest first', () => {
  const list = [rfq({ id: 'late', closes_at: at(90) }), rfq({ id: 'none', closes_at: null }), rfq({ id: 'old', result: { state: 'lost', at: at(-90) } }), rfq({ id: 'run', closes_at: at(-50), auction: auction('live', { ends_at: at(0.1) }) }), rfq({ id: 'new', result: { state: 'won', at: at(-9) } }), rfq({ id: 'soon', closes_at: at(5) })];
  assert.deepEqual(inOrder(list, now).map((r) => r.id), ['run', 'soon', 'late', 'none', 'new', 'old']);
  assert.equal(list[0].id, 'late');
});

test('first and last price, and what is new', () => {
  assert.deepEqual(ownPrices(rfq({ rounds: [round(1, 100), round(2, 90)] })), { first: 100, last: 90, currency: 'EUR' });
  assert.equal(ownPrices(rfq({ rounds: [round(1, 100)], auction: auction('live', { last: 80 }) })).last, 80); assert.equal(ownPrices(rfq({ rounds: [round(1, 100)], auction: auction('soon', { last: 80 }) })).last, 100); assert.equal(ownPrices(rfq()).first, null);
  const n = news({ rfqs: [rfq({ id: 'a' }), rfq({ id: 'b', unread: 2, rounds: [round(1, 5)] }), rfq({ id: 'c', auction: auction('live') })] }, now);
  assert.deepEqual(n.map((x) => [x.id, x.tab]), [['c', 'auction'], ['b', 'talk'], ['a', undefined]]);
});

test('time and money are written the way they are read', () => {
  assert.deepEqual([0, 59.2, 522, 4122].map(clock), ['00:00', '01:00', '08:42', '1:08:42']); assert.deepEqual([45, 180, 5400, 60, 3600].map(span), ['45 seconds', '3 minutes', '1 hour 30 minutes', '1 minute', '1 hour']);
  assert.equal(leftText(-5), 'Time is up'); assert.equal(leftText(3e4), '1 minute left'); assert.equal(lower(200, 150), '25.00%'); assert.equal(money(null, 'EUR'), '—'); assert.match(money(1234.5, 'TRY'), /^1,234\.50? ₺$/); assert.match(money(5, 'KZT'), / KZT$/);
  assert.equal(portal('/rfq/1', undefined, { view: 'auction' }), '/supplier/rfq/1?view=auction'); assert.equal(portal('', 'v9'), '/supplier?as=v9');
});

test('a typed bid is checked with the words of the rules', () => {
  const i = { last: 1000, max: 990 }, r = { big_drop: 20 };
  assert.deepEqual([null, NaN, 995, 990, 700].map((v) => { const c = checkBid(v, i, r, 'EUR'); return [c.ok, c.tone, c.sure]; }), [[false, '', false], [false, 'danger', false], [false, 'danger', false], [true, '', false], [true, 'warn', true]]);
  assert.match(checkBid(990, i, r, 'EUR').text, /^1\.00% below your last price \(10\.00 € less\)\.$/); assert.match(checkBid(995, i, r, 'EUR').text, /at most 990\.00 €/);
  assert.equal(checkBid(5, {}, r, 'EUR').text, 'This is your first price.');
});

test('ready steps are round sums that never pass the limit', () => {
  assert.equal(ready(66156, 1), 65450); assert.equal(ready(66156, 1, 65000), 65000); assert.equal(ready(0.05, 3), 0.04);
  for (const last of [3.2, 47.9, 812, 9999, 123456, 7_654_321]) for (const p of [1, 2, 3]) { const v = ready(last, p); assert.ok(v < last && v > last * (1 - (p + 0.6) / 100), `${last} −${p}% → ${v}`); }
});

test('every kind of auction has a name, its levels and rules that a firm can read', () => {
  const rules = { duration_s: 1800, ext_window_s: 120, ext_s: 180, ext_max: 5, ext_count: 0, step_kind: 'pct', step: 1, big_drop: 20, interval_s: 60, round: 1, rounds: 1, until_none: false, proxies: true };
  assert.equal(KINDS.filter((k) => !k.rare).length, 9); assert.equal(KINDS.length, 20); assert.equal(LEVELS.length, 8);
  for (const k of KINDS) {
    assert.ok(k.levels.includes(k.level), k.key); assert.equal(kindOf(k.key), k);
    const t = ruleTexts({ kind: k.key, engine: k.engine, rules: { ...rules, rounds: k.key === 'sealed_rounds' ? 3 : 1 }, currency: 'EUR', items: [{ by: 500 }] });
    assert.ok(t.length >= 3, k.key); assert.equal(new Set(t).size, t.length); assert.ok(t.includes('The result is binding. There is no negotiation afterwards.')); assert.ok(!t.join(' ').includes('{'), t.join(' '));
  }
  assert.ok(ruleTexts({ kind: 'english_rank', engine: 'english', rules, currency: 'EUR', items: [], weight: 1.05 }).some((x) => x.includes('multiplied by 1.05')));
  for (const why of ['soon', 'paused', 'closing', 'ended', 'between', 'out', 'accept', 'line', 'lead', 'high', 'over', 'price', 'round', 'left', 'empty', undefined]) assert.ok(!refusal({ state: 'no', why, max: 5, price: 6, no: 2 }, 'EUR').includes('{'), why);
});

test('the trial auction behaves like a real one and shows no more than the real one will', () => {
  const live = (kind, level) => ({ id: 'x', number: 'R-1-A1', kind, engine: 'english', scope: 'total', phase: 'soon', now: at(0), starts_at: at(1), looking: false, currency: 'EUR', state: 'in', level, due: false, items: [{ id: 'i', no: 1, name: 'Valves', lines: [], last: 777 }], rules: { duration_s: 1800, ext_window_s: 120, ext_s: 180, ext_max: 5, ext_count: 0, step_kind: 'pct', step: 1, big_drop: 20, interval_s: 60, round: 1, rounds: 1, until_none: false, proxies: true } });
  const shown = { 0: [], 1: ['lead'], 2: ['lead', 'place'], 3: ['firms', 'lead', 'place'], 4: ['gap', 'lead', 'place'], 5: ['best', 'first', 'lead'], 6: ['best', 'first', 'lead', 'place'], 7: ['all', 'best', 'firms', 'first', 'history', 'lead', 'place'] };
  for (const [lv, want] of Object.entries(shown)) { const i = trial(live('english_rank', +lv), () => 1000, () => 0.5).read().items[0]; assert.deepEqual(['all', 'best', 'firms', 'first', 'gap', 'history', 'lead', 'light', 'place'].filter((k) => i[k] !== undefined), want, `level ${lv}`); assert.equal(i.last, 100000, 'its amounts are invented, not those of the firm'); }
  let t = 1000; const s = trial(live('english_rank', 4), () => t, () => 0.5);
  assert.equal(s.read().items[0].place, 2); assert.deepEqual(s.put(99500), { state: 'no', why: 'high', max: 99000 }); assert.equal(s.put(0).why, 'empty'); assert.equal(s.put(98000).state, 'ok'); assert.equal(s.read().items[0].place, 1);
  t += 60; const mid = s.read(); assert.equal(mid.phase, 'live'); assert.equal(mid.left, 120); assert.ok(mid.items[0].place > 1, 'the others answer');
  t = 1000 + 175; const before = s.read().ends_at; assert.equal(s.put(80000).state, 'ok'); assert.ok(s.read().ends_at > before, 'a late bid makes it longer'); assert.equal(s.read().items[0].place, 1);
  t += 400; const end = s.read(); assert.equal(end.phase, 'ended'); assert.equal(end.items[0].won, true); assert.equal(s.put(70000).why, 'closing');
  const lights = trial(live('traffic_light', 1), () => 1000, () => 0.5).read().items[0]; assert.equal(lights.light, 'yellow'); assert.equal(lights.place, undefined);
  const beat = trial(live('english_beat', 2), () => 1000, () => 0.5); assert.equal(beat.read().items[0].max, undefined, 'the limit would tell the best price'); assert.equal(beat.put(98400).why, 'lead');
});

// ───────────── the board of the buyer and the mails ─────────────
const { COUNTS, gone, groups, lastDayFor, lastMove, reached, standingOf, waiting } = await import('../src/lib/invite-board.ts');
const { firmMail } = await import('../src/lib/supplier-mail.ts');
const firm = (x = {}) => ({ vendor: 'v', name: 'Alfa', city: null, standing: 'approved', sample: false, source: 'list', status: 'invited', tech: null, people: 1, mail: 'sent', mail_at: at(-3), mail_error: null, sent_at: at(-3), opened_at: null, entered_at: null, seen_at: null, inside: false,
  answer: null, answered_at: null, reason: null, note: null, terms_at: null, quoted_at: null, quoted_round: null, closed: false, total: null, currency: null, owes: true, out: false, called_at: null, reminders: 0, reminded_at: null, unread: 0, ...x });
const board = (firms, x = {}) => ({ now: at(0), closes_at: at(48), round: 1, sealed: false, hold: null, firms, ...x });

test('where a firm stands for the buyer, and the one thing to do about it', () => {
  for (const [text, act, x, b = {}] of [
    ['E-mail on its way', 'remind', {}], ['Not opened yet', 'remind', { mail: 'delivered' }], ['Opened, not signed in', 'remind', { mail: 'opened', opened_at: at(-1) }], ['Signed in, no answer', 'write', { entered_at: at(-1) }], ['Takes part', 'remind', { answer: 'yes' }],
    ['The e-mail came back', 'address', { mail: 'bounced' }], ['E-mail could not be sent', 'address', { mail: 'failed', mail_error: 'x' }], ['Invited', 'write', { mail: 'failed', mail_error: 'off' }], ['No e-mail address', 'address', { people: 0, mail: null }], ['Invited', null, { sample: true, mail: null }],
    ['Not invited yet', 'invite', { sent_at: null, mail: null }], ['Does not take part', 'reason', { answer: 'no' }], ['Taken off the list', 'back', { out: true, status: 'declined' }], ['Gave a quote', 'quote', { status: 'quoted', quoted_at: at(-1), owes: false }],
    ['Gave a quote', null, { status: 'quoted', quoted_at: at(-1), closed: true, owes: false }], ['Round 2 awaited', 'remind', { status: 'quoted', quoted_at: at(-30) }, { round: 2 }], ['Takes part', null, { answer: 'yes' }, { hold: 'R-1-A1' }],
  ]) { const s = standingOf(firm(x), board([], b), true); assert.deepEqual([s.text, s.act], [text, act], JSON.stringify(x)); }
  assert.equal(standingOf(firm(), board([]), false).act, null, 'nothing to do once it is closed');
});

test('the four counts, and whom a reminder reaches', () => {
  const f = [firm(), firm({ mail: 'opened', opened_at: at(-1) }), firm({ answer: 'yes', entered_at: at(-1) }), firm({ status: 'quoted', quoted_at: at(-1), owes: false }), firm({ answer: 'no', entered_at: at(-1) }), firm({ out: true, status: 'declined' }), firm({ sent_at: null, mail: null }), firm({ answer: 'yes', reminded_at: at(-0.5) })];
  assert.deepEqual(COUNTS.map((c) => f.filter(c.is).length), [7, 5, 3, 1]);
  assert.deepEqual(waiting(board(f), now), [f[0], f[1], f[2]]); assert.deepEqual(waiting(board(f, { hold: 'A' }), now), []);
  assert.deepEqual(f.map(reached), [1, 3, 5, 6, 4, 1, 0, 5]); assert.deepEqual(f.map(gone), [false, false, false, false, true, true, false, false]);
  assert.equal(lastMove(firm({ opened_at: at(-1), called_at: at(-2) })), at(-1)); assert.equal(lastMove(firm({ sent_at: null, mail_at: null })), null);
});

test('items that the same firms sell share a card', () => {
  const l = (no, category = null) => ({ id: `l${no}`, no, item: `I${no}`, qty: 1, unit: 'EA', category });
  assert.deepEqual(groups([l(1), l(2), l(3)], new Map([['a', [1, 2, 3]], ['b', [3]]])).map((g) => [g.lines.map((x) => x.no), g.firms]), [[[1, 2], ['a']], [[3], ['a', 'b']]]);
  assert.equal(groups([l(1, 'X'), l(2, 'Y')], new Map([['a', [1, 2]]])).length, 2);
});

test('mails to firms: every kind in both languages, with the link, without markup from outside', () => {
  const facts = { id: 'r', number: 'RFQ-1', title: 'Boru <b>x</b>', company: 'İmece', project: null, closes_at: at(48), by_hour: false, round: 1, lines: 4, buyer: 'Deniz' }, m = (lang) => ({ id: 'm', email: 'a@alfa.example', name: null, lang, firm: 'Alfa', vendor: 'v', token: 'tok' });
  const seen = new Set();
  for (const [kind, more] of [['invite'], ['reminder'], ['round'], ['message', { text: 'Hi <i>' }], ['auction', { starts: at(24) }], ['auction'], ['result'], ['notice'], ...['answer', 'addendum', 'moved', 'cancelled'].map((about) => ['notice', { about }])]) {
    const [en, tr] = ['en', 'tr'].map((l) => firmMail(m(l), facts, kind, more));
    for (const x of [en, tr]) { assert.ok(x.html.includes('/supplier/i/tok'), kind); assert.ok(!x.html.includes('<b>x</b>') && !x.html.includes('<i>'), kind); assert.ok(!/\{\w+\}/.test(x.subject + x.html), `${kind}: ${x.subject}`); }
    assert.notEqual(en.subject, tr.subject, `${kind} ${more?.about ?? ''} has a Turkish text`); seen.add(en.subject);
    for (const w of ['No password is needed', 'You get this mail because', 'Request</td>', 'Last day</td>', 'Items</td>', 'Buyer</td>']) assert.ok(!tr.html.includes(w), `${kind}: ${w}`);
  }
  assert.equal(seen.size, 12);
  // a closing day without an hour is that day, not the midnight after it; a cancelled request has none
  assert.match(firmMail(m('en'), { ...facts, closes_at: '2027-01-04T21:00:00Z' }, 'invite').html, /04\.01\.2027/); assert.doesNotMatch(firmMail(m('en'), facts, 'notice', { about: 'cancelled' }).html, /Last day/);
});

test('sending: one bad address does not stop the others, sample addresses get none, every fate is reported', async () => {
  const { mailAll, sendFirmMails } = await import('../src/lib/supplier-mail.ts');
  const facts = { id: 'r', number: 'RFQ-1', title: 'T', company: 'C', project: null, closes_at: null, by_hour: false, round: 1, lines: 1, buyer: null }, mail = (id, email) => ({ id, email, name: null, lang: 'en', firm: 'F', vendor: 'v', token: `t-${id}` });
  const calls = [], lots = [], db = { rpc: async (name, p) => { calls.push([name, p]); return { data: name === 'rfq_mail_facts' ? facts : name === 'rfq_mail_all' ? [mail('9', 'z@alfa.internal')] : null }; } };
  const [was, key] = [globalThis.fetch, process.env.RESEND_API_KEY];
  globalThis.fetch = async (_url, { body }) => { const l = JSON.parse(body); lots.push(l.length); return l.some((x) => x.to[0] === 'bad@alfa.internal') ? new Response(JSON.stringify({ message: 'invalid to' }), { status: 422 }) : new Response(JSON.stringify({ data: l.map((x) => ({ id: `srv-${x.to[0]}` })) }), { status: 200 }); };
  try {
    delete process.env.RESEND_API_KEY;
    assert.deepEqual(await sendFirmMails(db, [mail('1', 'a@alfa.internal')], 'invite', facts), { sent: 0, failed: 1 }); assert.deepEqual(calls.pop(), ['rfq_mail_sent', { p: [{ id: '1', ok: false, error: 'off' }] }]); assert.equal(lots.length, 0);
    process.env.RESEND_API_KEY = 'test';
    assert.deepEqual(await sendFirmMails(db, [mail('1', 'a@alfa.internal'), mail('2', 'bad@alfa.internal'), mail('3', 'c@alfa.internal'), mail('4', 'x@alfa.example')], 'invite', 'r'), { sent: 2, failed: 2 });
    const fate = new Map(calls.pop()[1].p.map((x) => [x.id, x])); assert.deepEqual([fate.get('1').provider, fate.get('2').error, fate.get('3').ok, fate.get('4').error], ['srv-a@alfa.internal', 'invalid to', true, 'no mailbox']);
    calls.length = 0; await mailAll(db, 'r', 'notice', { about: 'answer' }); await mailAll(db, 'r', 'notice', { about: 'moved' });
    assert.deepEqual(calls.filter(([n]) => n === 'rfq_mail_all').map(([, p]) => p.p_at_once), [false, true]);
  } finally { globalThis.fetch = was; if (key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = key; }
});

test('the last day offered for a request without one is a week ahead and never at a weekend', () => {
  assert.equal(lastDayFor('2027-01-04'), '2027-01-11'); // Monday
  assert.equal(lastDayFor('2027-01-02'), '2027-01-11'); // Saturday: the Monday after
  assert.equal(lastDayFor('2027-01-03'), '2027-01-11'); // Sunday
  assert.equal(lastDayFor('2027-02-24'), '2027-03-03'); // over the end of a month
});
