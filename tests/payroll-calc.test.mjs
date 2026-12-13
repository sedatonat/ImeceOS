// Payroll engine, SGK files and TCMB exchange rates: pure calculations with known examples. No network or database.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { grossToNet, incomeTax, netToGross, noticePay, noticeWeeks, periodDays, pickParams, r2, severancePay, toParams } = await import('../src/lib/payroll.ts');
const { buildAphbXml, buildExitNoticeXml, buildHireNoticeXml } = await import('../src/lib/sgk.ts');
const { fetchTcmb, parseTcmbXml, saveTcmbRates, toRateRows } = await import('../src/lib/fx-tcmb.ts');

// 2025 parameters (same as the sample row in migration 0055).
const P2025 = {
  min_wage_gross: 26005.5, sgk_floor: 26005.5, sgk_ceiling: 195041.4, sgk_employee_rate: 0.14, unemp_employee_rate: 0.01,
  sgk_employer_rate: 0.2075, employer_incentive_rate: 0.05, unemp_employer_rate: 0.02, stamp_rate: 0.00759,
  tax_brackets: [{ upto: 158000, rate: 0.15 }, { upto: 330000, rate: 0.2 }, { upto: 1200000, rate: 0.27 }, { upto: 4300000, rate: 0.35 }, { upto: null, rate: 0.4 }],
  mw_tax_exempt: true, mw_stamp_exempt: true, severance_ceiling: 46655.43,
};

test('rounding to kuruş has no floating point errors', () => {
  assert.equal(r2(260.055), 260.06);
  assert.equal(r2(26005.5 * 0.01), 260.06);
  assert.equal(r2(1.005), 1.01);
  assert.equal(r2(-2.675), -2.68);
});

test('income tax brackets work on the cumulative tax base', () => {
  assert.equal(incomeTax(0, 100000, P2025.tax_brackets), 15000);
  // 127.500 → 170.000: 30.500 × %15 + 12.000 × %20
  assert.equal(r2(incomeTax(127500, 42500, P2025.tax_brackets)), 6975);
  assert.equal(r2(incomeTax(5000000, 1000, P2025.tax_brackets)), 400);
});

test('2025 minimum wage: net 22.104,67, employer cost 30.621,48', () => {
  const r = grossToNet({ gross: 26005.5, month: 1 }, P2025);
  assert.equal(r.sgk_employee, 3640.77);
  assert.equal(r.unemp_employee, 260.06);
  assert.equal(r.income_tax, 0, 'minimum wage is exempt from income tax');
  assert.equal(r.stamp_tax, 0, 'minimum wage is exempt from stamp tax');
  assert.equal(r.net_pay, 22104.67);
  assert.equal(r.sgk_employer, 4095.87);
  assert.equal(r.unemp_employer, 520.11);
  assert.equal(r.employer_cost, 30621.48);
  // The exemption is still full in December (the cumulative minimum wage base does not change bracket).
  assert.equal(grossToNet({ gross: 26005.5, month: 12, prevCumTaxBase: 22104.67 * 11 }, P2025).net_pay, 22104.67);
});

test('2025 gross 50,000: income and stamp tax after exemption, cumulative bracket in the next month', () => {
  const jan = grossToNet({ gross: 50000, month: 1 }, P2025);
  assert.equal(jan.tax_base, 42500);
  assert.equal(jan.income_tax_calc, 6375);
  assert.equal(jan.income_tax_exempt, 3315.7);
  assert.equal(jan.income_tax, 3059.3);
  assert.equal(jan.stamp_tax, 182.12);
  assert.equal(jan.net_pay, 39258.58);
  const apr = grossToNet({ gross: 50000, month: 4, prevCumTaxBase: 127500 }, P2025);
  assert.equal(apr.income_tax_calc, 6975, 'April enters the 20% bracket');
  assert.equal(apr.income_tax, 3659.3);
  assert.equal(apr.cum_tax_base, 170000);
  // Totals are consistent: gross = deductions + net
  for (const r of [jan, apr]) assert.equal(r2(r.sgk_employee + r.unemp_employee + r.income_tax + r.stamp_tax + r.net_pay), r.total_gross);
});

test('SGK ceiling and missing days', () => {
  const hi = grossToNet({ gross: 300000, month: 1 }, P2025);
  assert.equal(hi.sgk_base, 195041.4);
  assert.equal(hi.sgk_employee, r2(195041.4 * 0.14));
  const half = grossToNet({ gross: 30000, month: 1, days: 15 }, P2025);
  assert.equal(half.gross, 15000);
  assert.equal(half.sgk_base, 15000);
  assert.equal(half.income_tax_exempt, Math.min(half.income_tax_calc, r2(incomeTax(0, r2(13002.75 - r2(13002.75 * 0.14) - r2(13002.75 * 0.01)), P2025.tax_brackets))));
});

test('overtime, extra payment, deduction and advance', () => {
  const r = grossToNet({ gross: 45000, month: 1, overtimeHours: 10, additions: 5000, deductions: 1000, advances: 2000 }, P2025);
  assert.equal(r.overtime_pay, r2((45000 / 225) * 10 * 1.5)); // 3.000
  assert.equal(r.total_gross, 53000);
  assert.equal(r.payout, r2(r.net_pay - 3000));
});

test('net to gross: the minimum wage and 39.258,58 net are recovered', () => {
  assert.equal(netToGross(22104.67, { month: 1 }, P2025).gross, 26005.5);
  const g = netToGross(39258.58, { month: 1 }, P2025);
  assert.ok(Math.abs(g.gross - 50000) <= 0.02, `gross ${g.gross}`);
  assert.ok(Math.abs(g.net_pay - 39258.58) <= 0.01);
  const g2 = netToGross(100000, { month: 6, prevCumTaxBase: 400000 }, P2025);
  assert.ok(Math.abs(g2.net_pay - 100000) <= 0.01);
});

test('severance pay is capped, only stamp tax; no right below 1 year', () => {
  const k = severancePay({ start: '2020-01-01', end: '2025-01-01', gross: 100000 }, P2025);
  assert.equal(k.days, 1827);
  assert.ok(k.capped);
  assert.equal(k.gross, r2(46655.43 * 1827 / 365));
  assert.equal(k.stamp_tax, r2(k.gross * 0.00759));
  assert.equal(k.net, r2(k.gross - k.stamp_tax));
  assert.equal(severancePay({ start: '2024-06-01', end: '2025-01-01', gross: 30000 }, P2025).eligible, false);
  assert.equal(severancePay({ start: '2020-01-01', end: '2025-01-01', gross: 30000 }, P2025).gross, r2(30000 * 1827 / 365));
});

test('notice period and notice pay', () => {
  assert.equal(noticeWeeks('2025-01-01', '2025-05-01'), 2);
  assert.equal(noticeWeeks('2024-01-01', '2025-01-01'), 4);
  assert.equal(noticeWeeks('2023-01-01', '2025-01-01'), 6);
  assert.equal(noticeWeeks('2020-01-01', '2025-01-01'), 8);
  const n = noticePay({ start: '2020-01-01', end: '2025-01-01', gross: 30000 }, P2025);
  assert.equal(n.gross, 56000);
  assert.equal(n.income_tax, 8400);
  assert.equal(n.net, r2(56000 - 8400 - r2(56000 * 0.00759)));
});

test('parameter selection: dated, the organisation row comes before the sample row', () => {
  const rows = [
    { id: 'a', org_id: null, valid_from: '2025-01-01' }, { id: 'b', org_id: null, valid_from: '2025-07-01' },
    { id: 'c', org_id: 'org', valid_from: '2025-07-01' }, { id: 'd', org_id: null, valid_from: '2026-01-01' },
  ];
  assert.equal(pickParams(rows, '2025-03-31').id, 'a');
  assert.equal(pickParams(rows, '2025-08-31').id, 'c');
  assert.equal(pickParams(rows, '2026-01-31').id, 'd');
  assert.equal(pickParams(rows, '2024-12-31'), undefined);
  const p = toParams({ ...P2025, min_wage_gross: '26005.50', tax_brackets: JSON.stringify(P2025.tax_brackets), mw_tax_exempt: true });
  assert.equal(p.min_wage_gross, 26005.5);
  assert.equal(p.tax_brackets[4].upto, null);
});

test('period days: partial in the month of entry and exit, 30 in a full month', () => {
  assert.equal(periodDays('2026-02', '2020-01-01'), 30);
  assert.equal(periodDays('2026-03', '2026-03-16'), 16);
  assert.equal(periodDays('2026-03', '2020-01-01', '2026-03-10'), 10);
  assert.equal(periodDays('2026-03', '2026-04-01'), 0);
  assert.equal(periodDays('2026-03', '2020-01-01', '2026-02-28'), 0);
});

// ───────────── SGK ─────────────
const W = { sicilNo: '21234010101234567890123456', name: 'Deneme İnşaat A.Ş.', taxNo: '1234567890' };
const ali = { tckn: '10000000146', firstName: 'Ali', lastName: 'Işık', occupationCode: '7112.01', docType: '01' };

test('hire and exit declarations: required fields, upper case, missing data warning', () => {
  const g = buildHireNoticeXml(W, [{ person: ali, startDate: '2026-03-16' }]);
  assert.deepEqual(g.errors, []);
  assert.match(g.xml, /<TCKIMLIKNO>10000000146<\/TCKIMLIKNO>/);
  assert.match(g.xml, /<SOYAD>IŞIK<\/SOYAD>/);
  assert.match(g.xml, /<GIRISTARIHI>16\.03\.2026<\/GIRISTARIHI>/);
  assert.match(g.xml, /<MESLEKKODU>7112\.01<\/MESLEKKODU>/);
  const c = buildExitNoticeXml(W, [{ person: ali, endDate: '2026-04-10', reasonCode: '04', earningsThisMonth: 11010, daysThisMonth: 10, earningsPrevMonth: 33030, daysPrevMonth: 30 }]);
  assert.deepEqual(c.errors, []);
  assert.match(c.xml, /<ISTENCIKISNEDENI>04<\/ISTENCIKISNEDENI>/);
  assert.match(c.xml, /<BULUNDUGUMUZDONEM>.*<HAKEDILENUCRET>11010\.00<\/HAKEDILENUCRET>.*<PRIMGUN>10<\/PRIMGUN>/);
  const bad = buildHireNoticeXml({ ...W, sicilNo: '' }, [{ person: { ...ali, tckn: '', occupationCode: null }, startDate: '2026-03-16' }]);
  assert.equal(bad.errors.length, 3);
});

test('APHB: period, rows, totals; asks for a reason when under 30 days', () => {
  const lines = [
    { person: ali, days: 30, earnings: 50000 },
    { person: { ...ali, tckn: '10000000078', firstName: 'Ayşe', lastName: 'Çelik' }, days: 16, earnings: 17616, startDay: 15 },
  ];
  const a = buildAphbXml(W, '2026-03', lines);
  assert.deepEqual(a.errors, []);
  assert.deepEqual(a.totals, { people: 2, days: 46, earnings: 67616 });
  assert.match(a.xml, /<YIL>2026<\/YIL><AY>03<\/AY>/);
  assert.match(a.xml, /<GIRISGUN>15<\/GIRISGUN>/);
  assert.match(a.xml, /<PEKTOPLAM>67616\.00<\/PEKTOPLAM>/);
  assert.match(a.xml, /not the exact schema/);
  const b = buildAphbXml(W, '2026-03', [{ person: ali, days: 20, earnings: 20000 }]);
  assert.equal(b.errors.length, 1);
});

// ───────────── TCMB ─────────────
const TCMB = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="isokur.xsl"?>
<Tarih_Date Tarih="11.12.2026" Date="12/11/2026" Bulten_No="2026/234">
  <Currency CrossOrder="0" Kod="USD" CurrencyCode="USD"><Unit>1</Unit><Isim>ABD DOLARI</Isim><CurrencyName>US DOLLAR</CurrencyName>
    <ForexBuying>42.1234</ForexBuying><ForexSelling>42.2001</ForexSelling><BanknoteBuying>42.0939</BanknoteBuying><BanknoteSelling>42.2634</BanknoteSelling><CrossRateUSD/><CrossRateOther/></Currency>
  <Currency CrossOrder="9" Kod="EUR" CurrencyCode="EUR"><Unit>1</Unit><Isim>EURO</Isim><CurrencyName>EURO</CurrencyName>
    <ForexBuying>49.5012</ForexBuying><ForexSelling>49.5904</ForexSelling><BanknoteBuying>49.4665</BanknoteBuying><BanknoteSelling>49.6648</BanknoteSelling><CrossRateUSD>1.1751</CrossRateUSD><CrossRateOther/></Currency>
  <Currency CrossOrder="12" Kod="JPY" CurrencyCode="JPY"><Unit>100</Unit><Isim>JAPON YENİ</Isim><CurrencyName>JAPENESE YEN</CurrencyName>
    <ForexBuying>27.0501</ForexBuying><ForexSelling>27.2292</ForexSelling><BanknoteBuying>26.9605</BanknoteBuying><BanknoteSelling>27.3313</BanknoteSelling><CrossRateUSD>155.72</CrossRateUSD><CrossRateOther/></Currency>
  <Currency CrossOrder="18" Kod="XDR" CurrencyCode="XDR"><Unit>1</Unit><Isim>ÖZEL ÇEKME HAKKI (SDR)</Isim><CurrencyName>SPECIAL DRAWING RIGHT (SDR)</CurrencyName>
    <ForexBuying>57.1234</ForexBuying><ForexSelling/><BanknoteBuying/><BanknoteSelling/><CrossRateUSD/><CrossRateOther>1.35</CrossRateOther></Currency>
</Tarih_Date>`;

test('TCMB today.xml: date, unit division, forex buying', () => {
  const b = parseTcmbXml(TCMB);
  assert.equal(b.date, '2026-12-11');
  assert.equal(b.bulletinNo, '2026/234');
  const usd = b.rates.find((r) => r.code === 'USD');
  assert.equal(usd.forexBuying, 42.1234);
  assert.equal(b.rates.find((r) => r.code === 'JPY').forexBuying, 0.270501, 'the 100 yen unit is divided');
  assert.equal(b.rates.find((r) => r.code === 'XDR').forexSelling, null);
  assert.deepEqual(toRateRows(b, ['USD', 'EUR']), [{ rate_date: '2026-12-11', currency: 'USD', rate_try: 42.1234 }, { rate_date: '2026-12-11', currency: 'EUR', rate_try: 49.5012 }]);
  assert.throws(() => parseTcmbXml('<html>bakım</html>'), /not recognised/);
});

test('TCMB: download is mocked, rates are upserted into the shared table', async () => {
  let asked = '';
  const fake = async (url) => { asked = url; return { ok: true, status: 200, text: async () => TCMB }; };
  const b = await fetchTcmb(fake);
  assert.equal(asked, 'https://www.tcmb.gov.tr/kurlar/today.xml');
  const calls = [];
  const admin = { from: (t) => ({ upsert: async (rows, o) => { calls.push({ t, rows, o }); return { error: null }; } }) };
  const r = await saveTcmbRates(admin, b);
  assert.equal(r.saved, 4);
  assert.equal(calls[0].t, 'exchange_rates');
  assert.equal(calls[0].o.onConflict, 'rate_date,currency');
  await assert.rejects(fetchTcmb(async () => ({ ok: false, status: 503, text: async () => '' })), /503/);
});
