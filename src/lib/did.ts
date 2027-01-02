// What a save really did. Most saves end on the page they were pressed on, so the page has to say by itself whether anything was saved.
// The server notes each write of an action in a short-lived cookie (supabase/noted.ts); the answer in the shell or in the open side panel reads it (components/Answers.tsx).

export const DID = 'did';
/** `c` rows changed · `z` writes that met no row · `n` database functions that write · `bad` the last refusal per table, unless a later write there went through. */
export type Did = { c: number; z: number; n: number; bad: Record<string, string> };
const NOTHING: Did = { c: 0, z: 0, n: 0, bad: {} };

export function readDid(raw: string | null | undefined): Did {
  try { return { ...NOTHING, ...JSON.parse(raw || '{}') }; } catch { return NOTHING; }
}

/** Database functions that saves call only to look something up (tests/did.test.mjs compares the list with the database). */
export const LOOKUPS = new Set(['acc_statement_accounts', 'acc_statement_left', 'approval_alone', 'approval_open', 'approval_people', 'approval_steps', 'can_see_price', 'core_file_perm', 'core_first_steps', 'core_leads', 'core_my_rights', 'current_org', 'has_perm', 'hr_paper_names', 'hse_find_people', 'mr_supply_numbers', 'msg_people', 'po_close_blockers', 'qc_party', 'rfq_auction_won', 'rfq_has_quote', 'rfq_is_sealed', 'rfq_mail_facts', 'st_day_facts', 'tm_can_edit_id', 'wh_open_orders']);

/** Written by the way and never what a save is for: logs, notices to others, lists that prepare themselves. */
const ASIDE = /^((audit_write|touch_last_seen|usage_record|msg_ensure_channels|dc_ensure_home|contract_defaults_ensure|\w+_history|\w+_views|dc_doc_events|edoc_events) \w+|notifications POST|notice_send POST|push_subscriptions PATCH)$/;

/** The write a request to the database makes, or null when it only reads. `counted`: the database can say how many rows it met. */
export function writeOf(url: string, method = 'GET'): { name: string; call: boolean; counted: boolean } | null {
  const m = /\/rest\/v1\/(rpc\/)?(\w+)/.exec(url), how = method.toUpperCase();
  if (!m || !['POST', 'PATCH', 'PUT', 'DELETE'].includes(how) || (m[1] && LOOKUPS.has(m[2])) || ASIDE.test(`${m[2]} ${how}`)) return null;
  return { name: m[2], call: !!m[1], counted: !m[1] && how !== 'POST' };
}

/** Number of rows a write met, from the `content-range` of its answer ("0-4/5", "*" + "/0"); null when it does not say. */
export const metRows = (range: string | null) => { const m = /\/(\d+)$/.exec(range ?? ''); return m ? +m[1] : null; };

// "Already there" and "no such row" are answers about the record, not refusals of the database.
const NO_ROW = new Set(['23505', 'PGRST116']);

export function note(was: Did, w: { name: string; call: boolean }, res: { ok: boolean; rows?: number | null; code?: string; message?: string }): Did {
  const bad = { ...was.bad };
  if (!res.ok && !NO_ROW.has(res.code ?? '')) return { ...was, bad: { ...bad, [w.name]: (res.message ?? '').slice(0, 160) } };
  delete bad[w.name];
  if (w.call) return { ...was, bad, n: was.n + (res.ok ? 1 : 0) };
  const met = res.ok ? res.rows ?? 1 : 0;
  return { ...was, bad, c: was.c + met, z: was.z + (met ? 0 : 1) };
}

type Marks = { getAttribute?: (name: string) => string | null } | null | undefined;
/** Whether a submit changes something. Search and filter forms go by "get", but a button inside one may have a server action of its own (the bulk buttons of a list).
 *  React marks a server action with the method "post" where the server drew the page, and with a "javascript:" address where the browser did. */
export function sendsAction(ev: { target: unknown; submitter?: unknown }): boolean {
  const marked = (el: Marks, how: string, to: string) => el?.getAttribute?.(how)?.toLowerCase() === 'post' || !!el?.getAttribute?.(to)?.startsWith('javascript:');
  return marked(ev.target as Marks, 'method', 'action') || marked(ev.submitter as Marks, 'formmethod', 'formaction');
}

export type Said = { tone: 'ok' | 'warn' | 'danger'; what: 'saved' | 'done' | 'nothing' | 'part' | 'not'; more?: string };

/** What to say after an action. `form`: a form was sent (and whether its button says "save"); `went`: the address the action led to; `here`: the page the button was on.
 *  Another page shows by itself what was saved. The same page with another selection does not, so there the answer is given, unless the address carries one. */
export function sayOf(d: Did, form: { save: boolean } | null, went: string | null, here = ''): Said | null {
  if (went && /[?&](hata|err)=/.test(went)) return null; // the refusal is already told
  const bad = Object.values(d.bad);
  if (bad.length) return d.c || went ? { tone: 'warn', what: 'part', more: bad[0] } : { tone: 'danger', what: 'not', more: bad[0] };
  if (!form) return null;
  const told = /[?&]ok=/.test(went ?? ''), stays = !went || went.split(/[?#]/)[0] === here;
  if (d.z && !d.c && !d.n && (stays || told)) return { tone: 'warn', what: 'nothing' };
  return stays && !told && (d.c || d.n) ? { tone: 'ok', what: form.save ? 'saved' : 'done' } : null;
}
