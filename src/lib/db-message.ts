// The database writes English (errors, notifications, blocker lists). For Turkish users, match the text
// against the known formats (% = a value) and rebuild it from the Turkish format.
import { database } from '../locales/tr/database';
import { uiLang } from './tx';

const PREFIX = /^[A-Z]{2,8}: /;
let rules: [RegExp, string][] | null = null;

function build(): [RegExp, string][] {
  return Object.entries(database)
    // Longest first, so a generic format does not swallow a more specific one.
    .sort(([a], [b]) => b.replace(/%/g, '').length - a.replace(/%/g, '').length)
    .map(([en, tr]) => {
      // Actions may strip a "SIGN: " style prefix before showing the message, so it is optional.
      const parts = en.replace(PREFIX, '').split(/(%%|%)/);
      const source = parts.map((p) => (p === '%' ? '([\\s\\S]*?)' : p === '%%' ? '%' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
      return [new RegExp(`^([A-Z]{2,8}: )?${source}$`), tr.replace(PREFIX, '')];
    });
}

/** The database writes 4,750,000.50; Turkish readers expect 4.750.000,50. */
const AMOUNT = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;

function known(message: string): string | null {
  for (const [re, tr] of (rules ??= build())) {
    const m = re.exec(message);
    if (!m) continue;
    let i = 2;
    // A value can itself be a known text ('invoice', a nested reason), so translate it too.
    return (m[1] ?? '') + tr.replace(/%%|%/g, (p) => { if (p === '%%') return '%'; const v = m[i++] ?? ''; return AMOUNT.test(v) ? v.replace(/[.,]/g, (c) => (c === ',' ? '.' : ',')) : dbMessage(v); });
  }
  return null;
}

export function dbMessage(message: string): string {
  if (uiLang() !== 'tr') return message;
  const whole = known(message);
  if (whole !== null || !message.includes(' · ')) return whole ?? message;
  // A list ("Orders: 3 · Leave: 12") is translated part by part, but only when every part is known.
  const parts = message.split(' · ').map(known);
  return parts.every((x) => x !== null) ? parts.join(' · ') : message;
}
