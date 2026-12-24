import type { SupabaseClient } from '@supabase/supabase-js';
import { alertCenter, type Alert } from './alerts';

/** Answers every question at once with "nothing there": an empty list, or nothing at all for one record and for a function. */
const nothing = (one: boolean): unknown => new Proxy({}, {
  get: (_, name) => (name === 'then'
    ? (done: (answer: unknown) => unknown) => Promise.resolve({ data: one ? null : [], error: null, count: 0 }).then(done)
    : () => nothing(one || name === 'single' || name === 'maybeSingle')),
});

/** The processes the alert centre watches, before any of them is read: the page shows the list at once and the numbers fill in. */
export async function alertTitles(): Promise<Alert[]> {
  const nobody = { from: () => nothing(false), rpc: () => nothing(true) };
  return (await alertCenter(nobody as unknown as SupabaseClient)).map((a) => ({ ...a, rows: [] }));
}
