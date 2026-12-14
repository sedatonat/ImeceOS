// Wave 4 · tender process (0096): every database message of the migration has a Turkish row, and the
// Turkish rows keep the same number of values (%) as the English text. The database rules themselves are
// smoke-tested on the database (see the migration header).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../src/locales/tr/wave4-tender.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { wave4Tender, wave4TenderDb } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
const sql = readFileSync(new URL('../supabase/migrations/0096_tender_process.sql', import.meta.url), 'utf8');

const messages = [...sql.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'")).filter((m) => /^[A-Z]{2,8}: /.test(m));
const count = (s) => (s.match(/%/g) ?? []).length;

test('every database message of 0096 has a Turkish row with the same number of values', () => {
  assert.ok(messages.length >= 15, 'messages found: ' + messages.length);
  for (const m of messages) {
    assert.ok(wave4TenderDb[m], 'missing Turkish row: ' + m);
    assert.equal(count(wave4TenderDb[m]), count(m), 'value count differs: ' + m);
  }
});

test('no Turkish database row is left without a message in the migration', () => {
  for (const k of Object.keys(wave4TenderDb)) assert.ok(messages.includes(k), 'row without message: ' + k);
});

test('UI rows keep their {placeholders}', () => {
  for (const [en, tr] of Object.entries(wave4Tender)) {
    const a = [...en.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join();
    const b = [...tr.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join();
    assert.equal(b, a, 'placeholders differ: ' + en);
  }
});

test('the new policy flags default to off', () => {
  for (const col of ['addendum_ack_required', 'open_questions_block_award', 'min_bid_days_on']) {
    assert.match(sql, new RegExp(col + '\\s+boolean not null default false'));
  }
});
