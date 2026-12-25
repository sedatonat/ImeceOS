// The bank's own file, read into lines (0166): MT940 and CAMT.053 as banks send them, or the table a bank's website gives as Excel or CSV.
import { fileLang, parseMoney } from './number';
import { parseSheet } from './sheet';
import { readXlsx } from './xlsx-read';
import { tx, type Lang } from './tx';

export type BankLine = { on: string; text: string; ref: string | null; amount: number };
export type BankFile = { lines: BankLine[]; from: string; to: string; opening: number | null; closing: number | null; currency: string | null; iban: string | null };
const cents = (v: number) => Math.round(v * 100) / 100;
export const total = (lines: BankLine[]) => cents(lines.reduce((a, l) => a + l.amount, 0));
/** Letters without accents and capitals, so that "İŞLEM TARİHİ" and "Islem tarihi" are the same word. The database has the same in core_plain. */
export const plain = (v: unknown) => String(v ?? '').replace(/İ/g, 'i').replace(/I/g, 'i').toLowerCase().replace(/[çğıöşüâîûäéèß]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u', ä: 'a', é: 'e', è: 'e', ß: 's' })[c]!).replace(/[^a-z0-9]+/g, ' ').trim();

/** 24.12.2026, 24/12/2026, 2026-12-24, with or without a time, or the day number of Excel. */
export function dayOf(v: string | number | null | undefined): string | null {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Math.floor(v - 25569) * 864e5).toISOString().slice(0, 10) : null;
  const s = String(v ?? '').trim(), a = s.match(/^(\d{4})-(\d{2})-(\d{2})/), b = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/);
  const iso = a ? `${a[1]}-${a[2]}-${a[3]}` : b ? `${b[3].length === 2 ? `20${b[3]}` : b[3]}-${b[2].padStart(2, '0')}-${b[1].padStart(2, '0')}` : null;
  return iso && !Number.isNaN(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso ? iso : null;
}

/** MT940: opening balance, one :61: line per movement with its :86: text, closing balance. */
function readMt940(text: string): BankFile {
  const tags: [string, string][] = [];
  for (const row of text.replace(/\r/g, '').split('\n')) {
    const t = row.match(/^:(\d{2}[A-Z]?):(.*)$/);
    if (t) tags.push([t[1], t[2]]); else if (tags.length && !/^[-{}]/.test(row)) tags[tags.length - 1][1] += `\n${row}`;
  }
  const num = (v: string) => { const [whole, part] = v.split(','); return Number(`${whole.replace(/\./g, '')}.${part || 0}`); }, ymd = (v: string) => `20${v.slice(0, 2)}-${v.slice(2, 4)}-${v.slice(4, 6)}`;
  const balance = (v?: string) => { const m = v?.match(/^([CD])(\d{6})([A-Z]{3})([\d.,]+)/); return m ? { v: (m[1] === 'D' ? -1 : 1) * num(m[4]), on: ymd(m[2]), cur: m[3] } : null; };
  const lines: BankLine[] = [];
  for (const [k, v] of tags) {
    if (k === '61') {
      const m = v.match(/^(\d{6})(\d{4})?(R?[CD])([A-Z])?([\d.,]+)([A-Z][A-Z0-9]{3})?([^\n/]*)(?:\/\/([^\n]*))?/);
      if (!m) throw new Error(tx('A line of the file could not be read: {l}', { l: v.slice(0, 40) }));
      // the day it was booked, when the bank names it besides the value date
      const value = ymd(m[1]), booked = m[2] ? `${Number(m[2].slice(0, 2)) === 12 && value.slice(5, 7) === '01' ? Number(value.slice(0, 4)) - 1 : Number(m[2].slice(0, 2)) === 1 && value.slice(5, 7) === '12' ? Number(value.slice(0, 4)) + 1 : value.slice(0, 4)}-${m[2].slice(0, 2)}-${m[2].slice(2)}` : value;
      lines.push({ on: booked, text: '', ref: (m[8] || m[7] || '').trim() || null, amount: cents((m[3] === 'C' || m[3] === 'RD' ? 1 : -1) * num(m[5])) });
    } else if (k === '86' && lines.length && !lines[lines.length - 1].text) lines[lines.length - 1].text = v.replace(/\?\d{2}/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const first = balance(tags.find(([k]) => k.startsWith('60'))?.[1]), last = balance(tags.filter(([k]) => k.startsWith('62')).pop()?.[1]);
  return finish(lines, first?.v ?? null, last?.v ?? null, first?.cur ?? last?.cur ?? null, tags.find(([k]) => k === '25')?.[1].match(/[A-Z]{2}\d{2}[A-Z0-9]{10,30}/)?.[0] ?? null, last?.on);
}

/** CAMT.053, the XML of ISO 20022. */
function readCamt(xml: string): BankFile {
  const s = xml.replace(/<(\/?)[\w-]+:/g, '<$1'), one = (t: string, tag: string) => t.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] ?? '', all = (t: string, tag: string) => Array.from(t.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g')), (m) => m[1]);
  const plus = (t: string) => (/CRDT/.test(one(t, 'CdtDbtInd')) ? 1 : -1), text = (t: string) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&(?:apos|#39);/g, "'").replace(/&quot;/g, '"').trim();
  const stmts = all(s, 'Stmt'), bal = stmts.flatMap((t) => all(t, 'Bal')).map((b) => ({ code: one(b, 'Cd'), v: plus(b) * Number(one(b, 'Amt')), on: (one(b, 'Dt').match(/\d{4}-\d{2}-\d{2}/) ?? [])[0] }));
  const lines = stmts.flatMap((t) => all(t, 'Ntry')).map((e): BankLine => {
    const rest = e.replace(/<NtryDtls>[\s\S]*<\/NtryDtls>/, ''), says = [...all(e, 'Ustrd'), ...all(e, 'Nm')].map(text).filter(Boolean);
    return { on: (one(rest, 'BookgDt') || one(rest, 'ValDt')).match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '', text: Array.from(new Set(says)).join(' ') || text(one(e, 'AddtlNtryInf')), ref: text(one(rest, 'AcctSvcrRef') || one(rest, 'NtryRef')) || null, amount: cents(plus(rest) * Number(one(rest, 'Amt'))) };
  });
  const first = bal.find((b) => b.code === 'OPBD' || b.code === 'PRCD'), last = bal.filter((b) => b.code === 'CLBD').pop();
  return finish(lines, first?.v ?? null, last?.v ?? null, s.match(/<Amt Ccy="([A-Z]{3})"/)?.[1] ?? null, one(s, 'IBAN') || null, last?.on);
}

// The headings of the banks' tables, most telling first. "Valör" is the day of the interest, not of the booking.
const HEADS: [string, RegExp][] = [
  ['on', /^(islem )?tarih(i)?( saat)?$|^islem tarihi|^(booking |transaction |posting )?date$|^buchungstag$|^datum$/], ['value', /valor|^value date|wertstellung/],
  ['text', /^aciklama|^islem aciklamasi|^(description|details|narrative|explanation)|verwendungszweck|buchungstext/], ['ref', /dekont|referans|fis no|islem no|^reference|^ref( no)?$|^receipt no|kundenreferenz/],
  ['debit', /^borc|^cikan|^giden|^debit|^withdrawal|^money out|^soll/], ['credit', /^alacak|^giren|^gelen|^credit|^deposit|^money in|^haben/], ['balance', /bakiye|balance|saldo/], ['amount', /tutar|^amount|betrag|miktar/],
];
/** The table of a bank's website. The heading row is the one that names a day and an amount; everything above it (name, branch, IBAN) is only looked through for the IBAN. */
function readTable(grid: (string | number)[][], lang?: Lang): BankFile {
  let at = -1, cols: Record<string, number> = {};
  for (let i = 0; i < Math.min(grid.length, 40) && at < 0; i++) {
    const c: Record<string, number> = {};
    grid[i].forEach((v, j) => { const h = plain(v), k = h && HEADS.find(([, re]) => re.test(h))?.[0]; if (k && !(k in c)) c[k] = j; });
    if (('on' in c || 'value' in c) && ('amount' in c || 'debit' in c && 'credit' in c)) { at = i; cols = c; }
  }
  if (at < 0) throw new Error(tx('No heading row with a date and an amount was found. The first row of the table must name its columns.'));
  const num = (v: string | number | undefined) => {
    if (typeof v === 'number') return v;
    const t = (v ?? '').replace(/\s*(TL|TRY|USD|EUR|GBP|₺|\$|€)\s*$/i, '').replace(/\s/g, ''), minus = /^\(.*\)$|-$/.test(t); // (1.250,00) and 1.250,00- are how some banks write money that went out
    if (!t) return null;
    const n = parseMoney(t.replace(/^\(|\)$|-$/g, ''), lang);
    return n === null ? NaN : minus ? -Math.abs(n) : n;
  };
  const cell = (r: (string | number)[], k: string) => (k in cols ? r[cols[k]] : undefined), rows: (BankLine & { balance: number | null })[] = [];
  for (const r of grid.slice(at + 1)) {
    const on = dayOf(cell(r, 'on')) ?? dayOf(cell(r, 'value'));
    if (!on) continue; // a total, a page number, an empty row
    const a = num(cell(r, 'amount')), d = num(cell(r, 'debit')), c = num(cell(r, 'credit')), amount = 'amount' in cols && a !== null && !Number.isNaN(a) ? a : (c ?? 0) - Math.abs(d ?? 0);
    if ([a, d, c].some((v) => v !== null && Number.isNaN(v))) throw new Error(tx('An amount of {d} could not be read: {l}', { d: on.split('-').reverse().join('.'), l: String(cell(r, 'amount') ?? cell(r, 'debit') ?? cell(r, 'credit')) }));
    if (!amount) continue;
    const b = num(cell(r, 'balance'));
    rows.push({ on, text: String(cell(r, 'text') ?? '').replace(/\s+/g, ' ').trim(), ref: String(cell(r, 'ref') ?? '').trim() || null, amount: cents(amount), balance: b !== null && !Number.isNaN(b) ? cents(b) : null });
  }
  // The running balance tells which way the table runs, also when all lines are of one day.
  const runs = (l: typeof rows) => l.slice(1).filter((r, i) => r.balance !== null && l[i].balance !== null && Math.abs(l[i].balance! + r.amount - r.balance) < 0.005).length, back = [...rows].reverse();
  const list = rows.length > 1 && (runs(back) > runs(rows) || runs(back) === runs(rows) && rows[0].on > rows[rows.length - 1].on) ? back : rows, first = list[0], last = list[list.length - 1];
  const head = grid.slice(0, at).flat().join(' ').replace(/\s/g, '');
  return finish(list.map(({ balance: _b, ...l }) => l), first?.balance != null ? cents(first.balance - first.amount) : null, last?.balance ?? null, null, head.match(/TR\d{24}|DE\d{20}/)?.[0] ?? null);
}
function finish(lines: BankLine[], opening: number | null, closing: number | null, currency: string | null, iban: string | null, until?: string): BankFile {
  if (!lines.length) throw new Error(tx('The file holds no movement.'));
  const days = lines.map((l) => l.on).filter(Boolean).sort();
  if (days.length < lines.length) throw new Error(tx('A line of the file has no date.'));
  return { lines, from: days[0], to: until && until > days[days.length - 1] ? until : days[days.length - 1], opening: opening === null ? null : cents(opening), closing: closing === null ? null : cents(closing), currency, iban };
}
/** Any of the files a bank gives. What cannot be read is refused with its reason; nothing is half read. */
export function readStatement(name: string, file: Buffer): BankFile {
  if (/\.xlsx$/i.test(name) || file.subarray(0, 2).toString('latin1') === 'PK') return readTable(readXlsx(file));
  let text = new TextDecoder('utf-8').decode(file);
  if (text.includes('\ufffd')) text = new TextDecoder('windows-1254').decode(file); // older bank programs still write in the Turkish code page
  if (/^\s*:?.{0,400}:61:/s.test(text.slice(0, 4000)) || /\n:61:/.test(text)) return readMt940(text);
  if (/<Document|<(\w+:)?BkToCstmrStmt/.test(text.slice(0, 2000))) return readCamt(text);
  return readTable(parseSheet(text), fileLang(text));
}
