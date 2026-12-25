// e-document use cases and composition root: database store + provider + queue.
// Use cases: issue a draft (number → XML → queue), drain the outbox, poll statuses, pull the inbox.
import { readUbl } from './read-ubl';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '../supabase/server';
import { tx } from '../tx';
import type { EdocSettings } from './port';
import { providerFor } from './providers';
import { processOutbox, type DocRef, type OutboxItem, type OutboxStore } from './queue';
import { buildDespatchXml, buildInvoiceXml, computeTotals, validateDespatch, validateInvoice, type DespatchData, type InvoiceData } from './ubl';
import { todayIst } from '@/lib/day';

const LOCK_MS = 10 * 60e3;

/** OutboxStore on Supabase (with the service role client). */
export function supabaseStore(s: SupabaseClient): OutboxStore {
  return {
    async claim(limit, now, orgId) {
      let q = s.from('edoc_outbox').select('id, org_id, document_id, inbox_id, op, idempotency_key, attempts, payload, state, locked_at')
        .in('state', ['pending', 'working']).lte('next_at', now.toISOString()).order('next_at').limit(limit * 2);
      if (orgId) q = q.eq('org_id', orgId);
      const { data } = await q;
      const out: OutboxItem[] = [];
      for (const r of data ?? []) {
        if (out.length >= limit) break;
        if (r.state === 'working' && r.locked_at && now.getTime() - Date.parse(r.locked_at) < LOCK_MS) continue;
        let u = s.from('edoc_outbox').update({ state: 'working', locked_at: now.toISOString() }).eq('id', r.id).eq('state', r.state);
        u = r.locked_at ? u.eq('locked_at', r.locked_at) : u.is('locked_at', null);
        const { data: got } = await u.select('id');
        if (got?.length) out.push({ id: r.id, org_id: r.org_id, document_id: r.document_id, inbox_id: r.inbox_id, op: r.op, idempotency_key: r.idempotency_key, attempts: r.attempts, payload: r.payload ?? {} });
      }
      return out;
    },
    async loadDocument(id) {
      const { data } = await s.from('edoc_documents').select('id, org_id, kind, status, ettn, number, xml, receiver_vkn, provider_ref').eq('id', id).maybeSingle();
      return (data as DocRef | null) ?? null;
    },
    async loadInbox(id) {
      const { data } = await s.from('edoc_inbox').select('id, ettn').eq('id', id).maybeSingle();
      return data ?? null;
    },
    async markDone(item) {
      await s.from('edoc_outbox').update({ state: 'done', done_at: new Date().toISOString(), locked_at: null, last_error: null, attempts: item.attempts + 1 }).eq('id', item.id);
    },
    async markRetry(item, error, nextAt) {
      await s.from('edoc_outbox').update({ state: 'pending', attempts: item.attempts + 1, last_error: error, next_at: nextAt.toISOString(), locked_at: null }).eq('id', item.id);
    },
    async markDead(item, error) {
      await s.from('edoc_outbox').update({ state: 'dead', attempts: item.attempts + 1, last_error: error, locked_at: null }).eq('id', item.id);
    },
    async patchDocument(id, patch) {
      const { error } = await s.from('edoc_documents').update(patch).eq('id', id);
      if (error) throw Object.assign(new Error(error.message), { retryable: false });
    },
    async answerInbox(id, status, note) {
      await s.from('edoc_inbox').update({ status, answer_note: note, answered_at: new Date().toISOString() }).eq('id', id);
    },
    async log(orgId, e) {
      await s.from('edoc_events').insert({ org_id: orgId, document_id: e.document_id ?? null, inbox_id: e.inbox_id ?? null, kind: e.kind, detail: e.detail ?? null, actor: null });
    },
  };
}

export async function loadSettings(s: SupabaseClient, orgId: string): Promise<EdocSettings | null> {
  const { data } = await s.from('edoc_settings').select('*').eq('org_id', orgId).maybeSingle();
  return (data as EdocSettings | null) ?? null;
}

/** Drains the queue. With orgId only that organisation's rows ("send now" on screen). */
export async function drainOutbox(admin: SupabaseClient, opts: { orgId?: string; limit?: number } = {}) {
  const cache = new Map<string, EdocSettings | null>();
  return processOutbox(supabaseStore(admin), async (org) => {
    if (!cache.has(org)) cache.set(org, await loadSettings(admin, org));
    return providerFor(cache.get(org), org);
  }, { limit: opts.limit ?? 50, orgId: opts.orgId });
}

/** Processes the queue of the signed-in person's organisation at once: the test provider lives in the database, a real one needs the server key (without it the queue waits). */
export async function runQueue(s: SupabaseClient, orgId: string, limit = 20) {
  await s.rpc('edoc_try_queue', { p_org: orgId });
  const admin = createAdminClient();
  if (admin) await drainOutbox(admin, { orgId, limit });
}

/** Inbox of one organisation, on demand. The test provider has nothing new without a server key; a real one cannot be asked without it (null). */
export async function askInbox(s: SupabaseClient, orgId: string) {
  const admin = createAdminClient();
  if (admin) return pullInbox(admin, orgId);
  return ((await loadSettings(s, orgId))?.provider ?? 'mock') === 'mock' ? { received: 0, errors: [] as string[] } : null;
}

/** Queues an hourly status check for documents that are sent and awaiting a reply. */
export async function enqueueStatusChecks(admin: SupabaseClient) {
  const hour = todayIst().slice(0, 13).replace(/[-T]/g, '');
  const { data } = await admin.from('edoc_documents').select('id, org_id').eq('status', 'sent').limit(2000);
  const rows = (data ?? []).map((d) => ({ org_id: d.org_id, document_id: d.id, op: 'status', idempotency_key: `${d.id}:status:${hour}` }));
  for (let k = 0; k < rows.length; k += 500) await admin.from('edoc_outbox').upsert(rows.slice(k, k + 500), { onConflict: 'org_id,idempotency_key', ignoreDuplicates: true });
  return rows.length;
}

/** Inbox: pulls new documents from the provider for every organisation that has settings. */
export async function pullInbox(admin: SupabaseClient, orgId?: string) {
  let q = admin.from('edoc_settings').select('*');
  if (orgId) q = q.eq('org_id', orgId);
  const { data: all } = await q;
  let n = 0;
  const errors: string[] = [];
  for (const st of (all ?? []) as EdocSettings[]) {
    try {
      const { data: last } = await admin.from('edoc_inbox').select('issue_date').eq('org_id', st.org_id).order('issue_date', { ascending: false }).limit(1).maybeSingle();
      const items = await providerFor(st, st.org_id).fetchInbox(last?.issue_date ?? undefined);
      if (!items.length) continue;
      const rows = items.map((i) => { const x = readUbl(i.xml); return { org_id: st.org_id, kind: i.kind, scenario: i.scenario, ettn: i.ettn, number: i.number, sender_vkn: i.senderId, sender_name: i.senderName, issue_date: i.issueDate, currency: i.currency, payable_amount: i.payableAmount, net_amount: x?.net ?? null, vat_amount: x?.vat ?? null, order_ref: x?.order_ref?.slice(0, 120) ?? null, xml: i.xml, provider_ref: i.providerRef }; });
      const { data: ins } = await admin.from('edoc_inbox').upsert(rows, { onConflict: 'org_id,ettn', ignoreDuplicates: true }).select('id');
      n += ins?.length ?? 0;
    } catch (e) {
      errors.push(`${st.org_id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { received: n, errors };
}

/**
 * Prepares a draft for sending (with the user's session, row rules apply):
 * reserve number → build XML → validate → save → queue. On error the document stays a draft.
 */
export async function issueDocument(s: SupabaseClient, docId: string): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  const { data: d } = await s.from('edoc_documents').select('*').eq('id', docId).maybeSingle();
  if (!d) return { ok: false, errors: [tx('Document not found, or you do not have access.')] };
  if (d.status !== 'draft') return { ok: false, errors: [tx('The document is not a draft.')] };
  // Validate before reserving a number, so an invalid draft leaves no gap in the numbering.
  const pre = buildXml(d, d.number ?? `${'AAA'}${String(d.issue_date).slice(0, 4)}000000001`);
  if (pre.errors.length) return { ok: false, errors: pre.errors };
  const { data: number, error: ne } = await s.rpc('edoc_reserve_number', { p_doc: docId });
  if (ne || !number) return { ok: false, errors: [ne?.message ?? tx('Could not reserve a number.')] };
  const built = buildXml(d, number as string);
  if (built.errors.length) return { ok: false, errors: built.errors };
  const { error: ue } = await s.from('edoc_documents').update({ xml: built.xml, line_total: built.totals.line, tax_total: built.totals.tax, withheld_total: built.totals.withheld, payable_amount: built.totals.payable }).eq('id', docId);
  if (ue) return { ok: false, errors: [ue.message] };
  const { error: qe } = await s.rpc('edoc_request', { p_doc: docId, p_op: 'send' });
  if (qe) return { ok: false, errors: [qe.message] };
  return { ok: true };
}

type DocRow = { kind: string; scenario: string; type_code: string; ettn: string; issue_date: string; currency: string; fx_rate: number | null; data: any };

/** XML and totals from the data object on the record. */
export function buildXml(d: DocRow, number: string) {
  if (!d.data?.supplier || !d.data?.customer || !Array.isArray(d.data?.lines)) return { errors: [tx('This draft holds no lines and no parties. Delete it and prepare it again from its source.')], xml: '', totals: { line: null, tax: null, withheld: null, payable: null } };
  if (d.kind === 'eirsaliye') {
    const x: DespatchData = { ...(d.data as DespatchData), ettn: d.ettn, number, issueDate: d.issue_date };
    const errors = validateDespatch(x);
    return { errors, xml: errors.length ? '' : buildDespatchXml(x), totals: { line: null, tax: null, withheld: null, payable: null } };
  }
  const x: InvoiceData = { ...(d.data as InvoiceData), kind: d.kind as 'efatura' | 'earsiv', scenario: d.scenario as 'TEMEL' | 'TICARI', typeCode: d.type_code as InvoiceData['typeCode'], ettn: d.ettn, number, issueDate: d.issue_date, currency: d.currency, fxRate: d.fx_rate ? Number(d.fx_rate) : undefined };
  const errors = validateInvoice(x);
  const t = computeTotals(x);
  return { errors, xml: errors.length ? '' : buildInvoiceXml(x), totals: { line: t.lineExtension, tax: t.vat, withheld: t.withheld, payable: t.payable } };
}
