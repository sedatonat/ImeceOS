// Four gaps around money (0166), the parts without a database: the files of the banks, what an open line may be, when a late client is asked again,
// which percentage says what, the final account of a subcontractor, and whether a bid held.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../src/lib/statement.ts'), M = await import('../src/lib/statement-match.ts'), C = await import('../src/lib/late-clients.ts');
const P = await import('../src/lib/percentages.ts'), F = await import('../src/lib/final-account.ts'), H = await import('../src/lib/bid-held.ts'), { xlsx } = await import('../src/lib/xlsx.ts');
const read = (name, text, enc = 'utf8') => S.readStatement(name, Buffer.isBuffer(text) ? text : Buffer.from(text, enc));
const short = (f) => f.lines.map((l) => [l.on, l.amount]);

test('the table a Turkish bank gives: heading somewhere below, amounts with comma, newest line on top', () => {
  const f = read('hareket.csv', ['Örnek Bankası A.Ş.;;;;', 'IBAN: TR12 0001 0002 0003 0004 0005 06;;;;', 'İşlem Tarihi;Açıklama;Dekont No;İşlem Tutarı;Bakiye',
    '24.12.2026 14:02;HAVALE MASRAFI;D-3;-12,50;1.237,50', '24.12.2026;GELEN EFT ANADOLU YOL;D-2;1.000,00;1.250,00', '23.12.2026;GİDEN EFT;D-1;(250,00);250,00', 'Toplam;;;737,50;'].join('\n'));
  assert.deepEqual(short(f), [['2026-12-23', -250], ['2026-12-24', 1000], ['2026-12-24', -12.5]], 'the oldest first, also within one day');
  assert.deepEqual([f.opening, f.closing, f.from, f.to, f.iban], [500, 1237.5, '2026-12-23', '2026-12-24', 'TR120001000200030004000506']);
  assert.equal(f.opening + S.total(f.lines), f.closing); assert.equal(f.lines[1].text, 'GELEN EFT ANADOLU YOL'); assert.equal(f.lines[1].ref, 'D-2');
});

test('separate columns for money out and money in, in the old Turkish code page', () => {
  const text = 'Tarih;Açıklama;Borç;Alacak;Bakiye\n01.12.2026;ÖDEME ŞANTİYE;1.250,75;;8.749,25\n02.12.2026;TAHSİLAT;;500;9.249,25\n', bytes = Buffer.from([...text].map((c) => ({ ç: 0xe7, Ö: 0xd6, Ş: 0xde, İ: 0xdd, ı: 0xfd, ş: 0xfe, ğ: 0xf0 })[c] ?? c.charCodeAt(0)));
  const f = read('ekstre.csv', bytes); assert.deepEqual(short(f), [['2026-12-01', -1250.75], ['2026-12-02', 500]]); assert.equal(f.opening, 10000); assert.equal(f.lines[0].text, 'ÖDEME ŞANTİYE');
  const en = read('statement.csv', 'Date,Description,Debit,Credit\n2026-12-01,Fee,"1,250.75",\n2026-12-02,Received,,500.00\n'); assert.deepEqual(short(en), [['2026-12-01', -1250.75], ['2026-12-02', 500]]); assert.equal(en.opening, null, 'a file without a balance says so');
});

test('the same as an Excel workbook, with real numbers and day numbers', () => {
  const f = read('ekstre.xlsx', xlsx([['Hesap hareketleri'], ['Tarih', 'Açıklama', 'Tutar', 'Bakiye'], [46379, 'EFT', -100.1, 899.9], ['24.12.2026', 'HAVALE', 50.05, 949.95]]));
  assert.deepEqual(short(f), [[new Date(Math.floor(46379 - 25569) * 864e5).toISOString().slice(0, 10), -100.1], ['2026-12-24', 50.05]]); assert.deepEqual([f.opening, f.closing], [1000, 949.95]);
});

test('MT940: marks of reversals, the booking day over a new year, texts over several rows', () => {
  const f = read('stmt.sta', [':20:STMT', ':25:TR120001000200030004000506', ':28C:1/1', ':60F:C261230USD1000,00', ':61:2701021231D100,50NTRFREF-1//BANK-1', ':86:?20PAYMENT?21TO SUPPLIER', ':61:261231C2000,NTRFNONREF', ':86:RECEIVED FROM', 'CLIENT',
    ':61:261231RD10,00NCHG', ':86:FEE GIVEN BACK', ':61:261231RC5,NMSC', ':86:TAKEN BACK', ':62F:C261231USD2904,50', '-}'].join('\r\n'));
  assert.deepEqual(short(f), [['2026-12-31', -100.5], ['2026-12-31', 2000], ['2026-12-31', 10], ['2026-12-31', -5]]); assert.deepEqual([f.opening, f.closing, f.currency, f.iban], [1000, 2904.5, 'USD', 'TR120001000200030004000506']);
  assert.equal(f.opening + S.total(f.lines), f.closing); assert.equal(f.lines[0].text, 'PAYMENT TO SUPPLIER'); assert.equal(f.lines[0].ref, 'BANK-1'); assert.equal(f.lines[1].text, 'RECEIVED FROM CLIENT');
});

test('CAMT.053: names with a prefix, the day of booking, text from the details', () => {
  const entry = (amt, mark, day, says) => `<ns:Ntry><ns:Amt Ccy="EUR">${amt}</ns:Amt><ns:CdtDbtInd>${mark}</ns:CdtDbtInd><ns:BookgDt><ns:Dt>${day}</ns:Dt></ns:BookgDt><ns:ValDt><ns:Dt>2026-12-28</ns:Dt></ns:ValDt><ns:AcctSvcrRef>R${amt}</ns:AcctSvcrRef><ns:NtryDtls><ns:TxDtls><ns:Amt Ccy="EUR">1</ns:Amt><ns:RmtInf><ns:Ustrd>${says}</ns:Ustrd></ns:RmtInf></ns:TxDtls></ns:NtryDtls></ns:Ntry>`;
  const bal = (code, amt, day) => `<ns:Bal><ns:Tp><ns:CdOrPrtry><ns:Cd>${code}</ns:Cd></ns:CdOrPrtry></ns:Tp><ns:Amt Ccy="EUR">${amt}</ns:Amt><ns:CdtDbtInd>CRDT</ns:CdtDbtInd><ns:Dt><ns:Dt>${day}</ns:Dt></ns:Dt></ns:Bal>`;
  const f = read('camt.xml', `<?xml version="1.0"?><ns:Document xmlns:ns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><ns:BkToCstmrStmt><ns:Stmt><ns:Acct><ns:Id><ns:IBAN>DE02100100100006820101</ns:IBAN></ns:Id></ns:Acct>${bal('OPBD', '10.00', '2026-12-23')}${bal('CLBD', '9.50', '2026-12-26')}${entry('1.50', 'DBIT', '2026-12-23', 'Fee &amp; tax')}${entry('1.00', 'CRDT', '2026-12-24', 'Interest')}</ns:Stmt></ns:BkToCstmrStmt></ns:Document>`);
  assert.deepEqual(short(f), [['2026-12-23', -1.5], ['2026-12-24', 1]]); assert.deepEqual([f.opening, f.closing, f.currency, f.iban, f.to], [10, 9.5, 'EUR', 'DE02100100100006820101', '2026-12-26']); assert.equal(f.lines[0].text, 'Fee & tax');
});

test('what cannot be read is refused, never half read', () => {
  assert.throws(() => read('x.csv', 'a;b\n1;2\n'), /heading row/); assert.throws(() => read('x.csv', 'Tarih;Tutar\n;5\n'), /no movement/); assert.throws(() => read('x.csv', 'Tarih;Tutar\n01.12.2026;on lira\n'), /could not be read/);
  assert.equal(S.dayOf('31.02.2026'), null); assert.equal(S.dayOf('1/12/26'), '2026-12-01'); assert.equal(S.plain('İŞLEM TARİHİ'), 'islem tarihi');
});

const line = (amount, text = '', x = {}) => ({ id: 'l', on_day: '2026-12-22', text, amount, currency: 'TRY', account: 'a', ...x }), entry = (id, amount, x = {}) => ({ id, journal_id: `j${id}`, number: `YF-${id}`, on_day: '2026-12-22', text: null, amount, party: null, source_table: null, source_id: null, account: 'a', ...x });
const invoice = (id, open, party, due = '2026-11-01') => ({ id, number: id, party_id: party, party, currency: 'TRY', open, due }), rule = (words, side) => ({ id: words, words, side, account_id: 'x', party_id: null, says: null });
const G = (l, x = {}) => M.guess(l, { entries: [], invoices: [], rules: [], ...x });

test('an open line is explained by the surest thing first', () => {
  assert.equal(G(line(-12.5, 'EFT HAVALE MASRAFI'), { rules: [rule('MASRAFI', 'out')] }).k, 'rule'); assert.equal(G(line(12.5, 'MASRAFI İADESİ'), { rules: [rule('MASRAFI', 'out')] }).k, 'none', 'a rule for money that goes out is none for money that comes in');
  assert.equal(M.ruleFor(line(-1, 'HESAP İŞLETİM ÜCRETİ MASRAFI'), [rule('masrafı', null), rule('hesap işletim', null)]).words, 'hesap işletim', 'the longer rule knows more');
  assert.equal(G(line(-100), { entries: [entry('1', -100, { on_day: '2026-11-20' })] }).k, 'entry'); assert.equal(G(line(-100), { entries: [entry('1', -100, { account: 'b' })] }).k, 'none', 'another bank account is another matter');
  assert.equal(G(line(-100), { entries: [entry('1', -100), entry('2', -100)] }).k, 'none', 'two of the same amount: a person has to choose'); assert.equal(G(line(-100, 'EFT DEMİRTEPE TESİSAT'), { entries: [entry('1', -100), entry('2', -100, { party: 'Demirtepe Sıhhi Tesisat' })] }).entry.id, '2');
  const inv = [invoice('F2', 732, 'Mavi Depoculuk', '2026-10-15'), invoice('F1', 732, 'Mavi Depoculuk'), invoice('F3', 732, 'Göksu')], g = G(line(732, 'GELEN EFT MAVİ DEPOCULUK KİRA', { currency: 'TRY' }), { invoices: inv });
  assert.deepEqual([g.k, g.invoice.number, g.more], ['invoice', 'F2', 1], 'the oldest invoice of the client named in the text'); assert.equal(G(line(732, 'GELEN EFT'), { invoices: inv }).k, 'none', 'three clients owe the same amount');
});

test('several entries together, and digits that changed places', () => {
  const g = G(line(-600), { entries: [entry('1', -100), entry('2', -500, { on_day: '2026-12-21' }), entry('3', 100), entry('4', -450)] }); assert.deepEqual([g.k, g.entries.map((e) => e.id)], ['group', ['1', '2']]);
  assert.equal(M.together(line(-90), [entry('1', -100), entry('2', 10)]).length, 2, 'an order with a correction that runs the other way'); assert.equal(M.together(line(-600), [entry('1', -100, { on_day: '2026-12-01' }), entry('2', -500)]), null, 'three weeks apart is no order');
  assert.ok(M.swapped(-5682202.08, -5862202.08)); assert.ok(!M.swapped(5682, 5782)); assert.ok(!M.swapped(5, 5)); const n = G(line(-5682202.08), { entries: [entry('1', -5862202.08)] }); assert.deepEqual([n.k, n.swapped, n.apart], ['near', true, 180000]);
  assert.equal(G(line(-90, 'EFT DEMİRTEPE'), { entries: [entry('1', -100, { party: 'Demirtepe' })] }).k, 'near'); assert.equal(G(line(-90, 'EFT'), { entries: [entry('1', -100, { party: 'Demirtepe' })] }).k, 'none');
});

const talk = (id, kind, on_day, x = {}) => ({ id, party_id: 'p', invoice_id: null, kind, on_day, person: null, says: null, promise_on: null, promise_amount: null, currency: null, next_on: null, closed_on: null, result: null, created_by: null, ...x });
const next = (chases, promises = [], x = {}) => C.nextStep({ oldest_due: '2026-12-01', next_due: null, late: ['i'], ...x }, chases, promises, C.STEPS, '2026-12-25'), said = (id, state) => ({ id, party_id: 'p', promise_on: '2026-12-20', came: 0, state, latest: true });

test('a late client is asked step by step, and a promise stops the steps until its day', () => {
  assert.deepEqual(next([]), { k: 'step', kind: 'call', on: '2026-12-16', now: true }, 'twenty-four days late: the call, not the mail'); assert.deepEqual(next([talk('1', 'call', '2026-12-17')]), { k: 'step', kind: 'letter', on: '2026-12-31', now: false });
  assert.deepEqual(next([talk('1', 'call', '2026-11-02')]).now, true, 'a call about an older debt does not count'); assert.equal(next([], [], { oldest_due: null, next_due: '2027-01-05' }).k, 'due');
  const p = talk('1', 'call', '2026-12-17', { promise_on: '2026-12-20' }); assert.deepEqual([next([p], [said('1', 'waiting')]).k, next([p], [said('1', 'broken')]).k, next([p], [said('1', 'broken')]).now], ['waiting', 'broken', true]);
  assert.equal(next([talk('2', 'call', '2026-12-22', { next_on: '2026-12-28' }), p], [said('1', 'broken')]).k, 'again', 'somebody has already asked again'); assert.equal(next([talk('2', 'call', '2026-12-22', { next_on: '2026-12-25' })]).now, true);
  assert.equal(next([talk('1', 'dispute', '2026-12-17')]).k, 'dispute'); assert.equal(next([talk('1', 'dispute', '2026-12-17', { invoice_id: 'other' })]).k, 'step', 'an objection to another invoice'); assert.equal(next([talk('1', 'legal', '2026-12-17')]).k, 'legal'); assert.equal(next([talk('1', 'legal', '2026-12-17', { closed_on: '2026-12-20' })]).k, 'end');
});

test('interest, the worth of a word, and a text in the language of the client', () => {
  assert.equal(C.lateInterest(36500, '2026-12-15', 42, '2026-12-25'), 420); assert.equal(C.lateInterest(36500, '2026-12-25', 42, '2026-12-25'), 0); assert.equal(C.lateInterest(100, '2026-01-01', null, '2026-12-25'), 0);
  assert.deepEqual(C.word([said('1', 'kept'), said('2', 'late'), said('3', 'broken'), said('4', 'waiting')]), { kept: 1, of: 3 });
  const d = { client: 'Mavi', person: null, firm: 'İmece', today: '2026-12-25', payBy: '2027-01-08', rows: [{ number: 'F1', due: '2026-12-15', open: 100, currency: 'TRY', interest: 1, pct: 42, stop: '2027-01-14' }], totals: '100 TRY', interest: '1 TRY', hard: true };
  assert.match(C.reminderText(d, 'tr'), /gecikme faizi: 1 TRY/); assert.match(C.reminderText(d, 'tr'), /14\.01\.2027/); assert.match(C.reminderText(d, 'en'), /suspend the work after 14\.01\.2027/); assert.doesNotMatch(C.reminderText({ ...d, hard: false }, 'en'), /[Ii]nterest|suspend/, 'the friendly one threatens with nothing');
});

test('seven percentages: only a gap that means something is spoken of', () => {
  const p = { time: 60, plan: 60, done: 52, earned: 52, billed: 40, subs: 63, spent: 58 }, r = P.readings(p, { contract: 1000, cost: 800 });
  assert.deepEqual(r.map((x) => [x.k, x.points, x.amount]), [['behind', 8, null], ['unbilled', 12, 120], ['subs_ahead', 11, null], ['cost_ahead', 6, 48]]); assert.deepEqual(P.readings({ ...p, plan: 54, billed: 50, subs: 60, spent: 53 }, { contract: 1, cost: 1 }), []);
  assert.deepEqual(P.readings({ ...p, plan: null, time: 40, billed: 70, subs: null, spent: 40 }, { contract: 0, cost: 0 }).map((x) => x.k), ['ahead', 'overbilled', 'cost_behind']);
  assert.equal(P.share(105, 100), 105, 'more than the whole stays visible'); assert.equal(P.share(5, 0), null); assert.equal(P.timePassed('2026-01-01', '2026-12-31', '2027-03-01'), 100); assert.ok(P.timePassed('2026-01-01', '2026-12-31', '2026-07-01', 60) < P.timePassed('2026-01-01', '2026-12-31', '2026-07-01'), 'days that were granted make the time longer');
});

const sub = (x = {}) => F.asRow({ po_id: 'o', number: 'SC-1', title: 'Concrete', currency: 'TRY', value: '1000', changes: 0, asked_n: 0, asked: 0, work: 960, extra: 50, vat_pct: 20, keep_rate: 5, kept: 48, advance_pct: 10, advance: 100, cut: 0, due: 30, paid: 30, bills: 9, waiting: 0, claims: [], punch: 0, ncr: 0, bonds: [], ...x });
const final = (x = {}) => F.asFinal({ id: 'f', po_id: 'o', keep_pct: 2.5, theirs: 1100, agreed: null, claims: [], bill_id: null, release_id: null, closed_on: null, defects_until: '2027-12-31', ...x }), point = (what, theirs, ours, settled = null) => F.asPoint({ id: what, final_id: 'f', what, theirs, ours, settled });

test('a subcontract goes from the last work to the last payment', () => {
  const bills = new Map([['b', { period_no: 10, status: 'draft', extra: 20 }], ['p', { period_no: 10, status: 'paid', extra: 20 }], ['r', { period_no: 11, status: 'paid', extra: 0 }]]), st = (f, r = {}, ended = false) => F.stageOf(sub(r), f && final(f), bills, ended, '2026-12-25');
  assert.deepEqual([st(null, { work: 900 }), st(null), st(null, { work: 100 }, true), st(null, { bills: 0 }, true)], ['running', 'ready', 'ready', 'running']);
  assert.deepEqual([st({}), st({ agreed: 1050 }), st({ agreed: 1050, bill_id: 'b' }), st({ agreed: 1050, bill_id: 'p' }), st({ agreed: 1050, bill_id: 'p', defects_until: '2026-12-25' }), st({ agreed: 1050, bill_id: 'p', release_id: 'r' }), st({ agreed: 1050, bill_id: 'p', keep_pct: 0 }), st({ closed_on: '2026-12-25' })], ['open', 'agreed', 'billed', 'defects', 'release', 'finish', 'finish', 'closed']);
});

test('what both sides say the work is worth, and what stays unexplained', () => {
  const s = F.sidesOf(sub(), final(), [point('a', 40, 10, 25), point('b', 30, 0)]); assert.deepEqual([s.base, s.settled, s.ours, s.agreed, s.undecided.length, s.unexplained, s.apart], [1010, 25, 1020, 1035, 1, 20, 30]);
  const bills = new Map([['p', { period_no: 10, status: 'paid', extra: 25 }]]); assert.equal(F.sidesOf(sub({ extra: 75 }), final({ bill_id: 'p' }), [], bills).base, 1010, 'what the closing bill added is not counted a second time');
  const pay = F.toPay(sub(), final(), 1035, 40); assert.deepEqual(pay, { more: 25, held: 24, back: 24, claims: 40, vat: 5, unpaid: 0, total: 14 });
  const c = Object.fromEntries(F.checksOf(sub({ advance: 60, waiting: 1, claims: [{ id: 'c', amount: 5 }], bonds: [{ id: 'g', amount: 1, until: '2027-06-01' }, { id: 'h', amount: 1, until: null }] }), final()).map((x) => [x.k, x.ok])); assert.deepEqual(c, { bills: false, changes: true, advance: false, punch: true, ncr: true, claims: false, bonds: false });
});

test('a bid is held against the real cost of one unit, and the next one learns from it', () => {
  const rates = { labour_rate: 300, overhead_pct: 10, risk_pct: 5, profit_pct: 8 }, item = (id, qty, o) => ({ id, sort: 0, code: null, section: null, description: id, unit: 'm3', qty, work_code: null, labour_hours: null, material: null, machine: null, subcontract: null, source: null, source_note: null, ...o });
  const items = [item('Concrete C30', 100, { material: 90, machine: 10 }), item('Steel', 10, { material: 1000 }), item('Fence', 5, { subcontract: 20 }), item('Free', 5, {})], a = (item_id, unit_cost, qty = null) => ({ item_id, unit_cost, qty, source: 'orders', note: null, on_day: '2026-12-01' });
  const h = H.heldRows(items, [a('Concrete C30', 120, 110), a('Steel', 1010)], rates); assert.deepEqual(h.rows.map((r) => [r.item.id, r.state, r.pct, r.effect]), [['Concrete C30', 'dearer', 20, 2200], ['Steel', 'held', 1, 100], ['Fence', 'open', null, null]], 'a line without a price is no line of the bid');
  assert.equal(h.known, 2); assert.equal(h.effect, 2300); assert.equal(Math.round(h.covered), 100); assert.equal(H.margin(1000, 930), 7.000000000000001); assert.equal(H.margin(0, 5), null); assert.ok(Math.abs(H.bidMargin(items, rates) - 8 / 1.08) < 1e-9);
  const known = [{ title: 'Motorway', item: items[0], rates, real: 120 }]; assert.deepEqual(H.earlierLike({ description: 'Concrete C30 for piers', unit: 'M3', work_code: null }, known).map((e) => [e.title, e.pct]), [['Motorway', 20]]); assert.deepEqual(H.earlierLike({ description: 'Concrete C30', unit: 'ton', work_code: null }, known), []);
});
