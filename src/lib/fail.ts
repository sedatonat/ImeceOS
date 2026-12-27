import { redirect } from 'next/navigation';
import { getURLFromRedirectError } from 'next/dist/client/components/redirect';
import { isRedirectError } from 'next/dist/client/components/redirect-error';
import { sentHeader } from './request';
import { tx, L } from './tx';
import { dbMessage } from './db-message';

/*
 * Error and success pattern (Block 3 · ease of use)
 *
 * When a server action cannot do its job it calls `fail(…)`: the user returns to the page they came from
 * with `?hata=` and a red banner appears at the top. `fail` turns a raw database error (uniqueness, foreign
 * key, check, not null, RLS "row-level security", date/number format) into a plain sentence with
 * `humanError`; our own `raise exception` texts and already readable messages pass through unchanged, so
 * writing `fail(error.message)` or `fail(error)` in actions is enough.
 * On success the action ends with `ok(tx('Saved'))`: the user returns with `?ok=` and a green banner appears
 * (components/Answers.tsx). An action that stays on its page may end without a word: the person then sees "Saved."
 * or what the database refused, read from what its writes did (lib/did.ts). To wrap an action we cannot touch (in another file) use
 * `withOk(() => action(f), 'message')`: if the action redirects by itself, `ok` is added to that address; if
 * it returns with `hata`, it is left alone. Form data is not lost: `FormKeeper` in the shell
 * (FormKeeper.tsx) keeps the fields of a submitted form in the browser session (sessionStorage); if the
 * page returns with `?hata=` the fields are refilled, if it returns with `?ok=` the draft is deleted and a
 * form marked `data-reset` is cleared. Password, file and hidden fields are not stored; add `data-nodraft`
 * to leave a form out.
 */

type DbErr = { message?: string; code?: string; details?: string | null; hint?: string | null };

/** Known constraint names → a sentence the user understands. Add new constraints here. Translated where used. */
const CHECKS: [RegExp, string][] = [
  [/amount/i, 'The amount must be greater than zero.'],
  [/qty|quantity/i, 'The quantity must be greater than zero.'],
  [/description/i, 'The description cannot be left empty.'],
  [/date|_on_/i, 'The date breaks a rule (e.g. the finish cannot be before the start).'],
  [/status/i, 'This status value is not valid.'],
  [/category|type/i, 'The selected type is not valid.'],
];

const FIELD: Record<string, string> = L({
  number: 'number', code: 'code', job_no: 'job number', tax_no: 'tax number', email: 'email', name: 'name',
  title: 'title', project_id: 'project', vendor_id: 'vendor', report_date: 'date', item_no: 'item number',
}, true);
const fieldName = (c?: string) => (c ? FIELD[c] ?? c.replace(/_/g, ' ') : '');

/**
 * Turns a raw database / network error into a plain sentence. Unrecognized text is returned as is
 * (so our own `raise exception` messages and already readable warnings are kept).
 */
export function humanError(e: unknown): string {
  if (e == null) return tx('The operation could not be completed.');
  const err: DbErr = typeof e === 'string' ? { message: e } : e instanceof Error ? { message: e.message } : (e as DbErr);
  const m = String(err.message ?? '').trim();
  const code = err.code ?? '';
  const det = `${m} ${err.details ?? ''}`;

  if (code === '23505' || /duplicate key value/i.test(m)) {
    const k = /Key \(([^)]+)\)=\(([^)]*)\)/.exec(det);
    if (k) {
      const cols = k[1].split(',').map((s) => s.trim());
      const vals = k[2].split(',').map((s) => s.trim());
      const i = cols.length - 1, col = cols[i] === 'org_id' && i > 0 ? cols[i - 1] : cols[i];
      const v = vals[cols.indexOf(col)] ?? '';
      return tx('This {field} is already in use{value}. Enter a different value or open the existing record.', { field: fieldName(col), value: v && v.length < 60 ? ` (${v})` : '' });
    }
    return tx('A record with the same details already exists. Enter a different value or open the existing record.');
  }
  if (code === '23503' || /violates foreign key constraint/i.test(m)) {
    if (/update or delete on table/i.test(m) || /is still referenced/i.test(det)) return tx('This record is used by other records and cannot be deleted. Remove the linked records first or deactivate it.');
    return tx('The selected linked record was not found (it may be deleted or belong to another organisation). Select it again from the list.');
  }
  if (code === '23514' || /violates check constraint/i.test(m)) {
    const c = /constraint "([^"]+)"/.exec(m)?.[1] ?? '';
    const hit = CHECKS.find(([re]) => re.test(c));
    return hit ? tx(hit[1]) : tx('One of the entered values breaks a rule. Check the amount, quantity and date fields.');
  }
  if (code === '23502' || /null value in column/i.test(m)) {
    const c = /column "([^"]+)"/.exec(m)?.[1];
    return c ? tx('Required field is empty: {field}.', { field: fieldName(c) }) : tx('Required field is empty.');
  }
  if (code === '42501' || /row-level security|permission denied for/i.test(m)) return tx('You are not authorised for this action. If you need it, ask your administrator to add it to your role.');
  if (code === 'PGRST116' || /JSON object requested, multiple \(or no\) rows/i.test(m)) return tx('Record not found, or you are not allowed to see it.');
  if (code === '22P02' || /invalid input syntax/i.test(m)) return tx('A field has an invalid format (number, date or choice). Check the fields.');
  if (code === '22007' || code === '22008' || /date\/time field value out of range|invalid input value for enum/i.test(m)) return tx('The date or choice value is invalid.');
  if (code === '22003' || /numeric field overflow/i.test(m)) return tx('The number is too large; check the value.');
  if (/JWT expired|invalid JWT|Auth session missing/i.test(m)) return tx('Your session has expired. Refresh the page and sign in again.');
  if (/^(TypeError: )?fetch failed|ECONNREFUSED|ETIMEDOUT/i.test(m)) return tx('The server could not be reached. Check your connection and try again; what you entered is kept.');
  if (/payload too large|body exceeded/i.test(m)) return tx('The file is too large. Choose a smaller file.');
  return m ? dbMessage(m) : tx('The operation could not be completed.');
}

/** Path (+ query) of the page the request came from, with `hata` and `ok` removed by withParam. */
function backUrl(): string {
  const ref = sentHeader('referer') || '/app';
  let u: URL;
  try { u = new URL(ref); } catch { u = new URL('https://x/app'); }
  return u.pathname + u.search;
}
const withParam = (to: string, k: 'ok' | 'hata', msg: string) => {
  const u = new URL(to, 'https://x');
  u.searchParams.delete('hata'); u.searchParams.delete('ok');
  u.searchParams.set(k, msg.slice(0, 300));
  return u.pathname + u.search;
};

/** Error to show the user: returns to the originating page with ?hata=. A raw database error is turned into a readable sentence. */
export function fail(msg: unknown): never {
  redirect(withParam(backUrl(), 'hata', humanError(msg)));
}

/** Success: returns to `to` (or the originating page) with ?ok=; the green banner in the shell shows the message. */
export function ok(msg: string, to?: string): never {
  redirect(withParam(to ?? backUrl(), 'ok', msg));
}

/**
 * Wraps an action from another file with a success message. If the action redirects itself (e.g. to the new record)
 * `ok` is added to that address; if it returns with `?hata=` or throws another error it is left alone.
 */
export async function withOk(run: () => Promise<unknown>, msg: string, to?: string): Promise<never> {
  try {
    await run();
  } catch (e) {
    if (isRedirectError(e)) {
      const url = getURLFromRedirectError(e);
      if (url && !/[?&]hata=/.test(url)) redirect(withParam(url, 'ok', msg));
    }
    throw e;
  }
  ok(msg, to);
}
