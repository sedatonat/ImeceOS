// Send queue (outbox): each request is a row; temporary error → wait and retry, permanent error → the document is rejected.
// Outbox worker. Pure orchestration over two ports: OutboxStore (database) and EdocProvider (integrator).
// Same idempotency key never produces a second send: the database key is unique and the provider receives it too.
import { tx } from '../tx';
import type { EdocKind, EdocProvider, RemoteStatus } from './port';

export type OutboxOp = 'send' | 'status' | 'cancel' | 'answer';

export type OutboxItem = {
  id: string;
  org_id: string;
  document_id: string | null;
  inbox_id: string | null;
  op: OutboxOp;
  idempotency_key: string;
  attempts: number;
  payload: Record<string, unknown>;
};

export type DocRef = {
  id: string;
  org_id: string;
  kind: EdocKind;
  status: string;
  ettn: string;
  number: string | null;
  xml: string | null;
  receiver_vkn: string;
  provider_ref: string | null;
};

export type DocPatch = { status?: string; provider?: string; provider_ref?: string; answer_note?: string | null; sent_at?: string; answered_at?: string };

export interface OutboxStore {
  /** Marks due rows as "working" and returns them (no other worker takes the same row). */
  claim(limit: number, now: Date, orgId?: string): Promise<OutboxItem[]>;
  loadDocument(id: string): Promise<DocRef | null>;
  loadInbox(id: string): Promise<{ id: string; ettn: string } | null>;
  markDone(item: OutboxItem, note?: string): Promise<void>;
  markRetry(item: OutboxItem, error: string, nextAt: Date): Promise<void>;
  markDead(item: OutboxItem, error: string): Promise<void>;
  patchDocument(id: string, patch: DocPatch): Promise<void>;
  answerInbox(id: string, status: 'accepted' | 'rejected', note: string | null): Promise<void>;
  log(orgId: string, e: { document_id?: string | null; inbox_id?: string | null; kind: string; detail?: string }): Promise<void>;
}

export const MAX_ATTEMPTS = 8;

/** 1 min, 2 min, 4 min … at most 6 hours. */
export function backoffMs(attempt: number): number {
  return Math.min(6 * 3600e3, 60e3 * 2 ** Math.max(0, attempt - 1));
}

const isRetryable = (e: unknown) => (e && typeof e === 'object' && 'retryable' in e ? Boolean((e as { retryable: unknown }).retryable) : true);
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

/** New document status from the remote status; null when there is no transition. */
export function nextStatus(current: string, remote: RemoteStatus): string | null {
  const to: Partial<Record<RemoteStatus, string>> = { sent: 'sent', accepted: 'accepted', rejected: 'rejected', cancelled: 'cancelled' };
  const t = to[remote];
  if (!t || t === current) return null;
  const allowed: Record<string, string[]> = { queued: ['sent', 'rejected'], sent: ['accepted', 'rejected', 'cancelled'], accepted: ['cancelled'] };
  return allowed[current]?.includes(t) ? t : null;
}

/** Splits jumps such as queued → accepted into valid steps (queued → sent → accepted). */
async function moveTo(store: OutboxStore, doc: DocRef, remote: RemoteStatus, base: DocPatch, now: Date) {
  let cur = doc.status;
  if (cur === 'queued' && (remote === 'accepted' || remote === 'cancelled')) {
    await store.patchDocument(doc.id, { ...base, status: 'sent', sent_at: now.toISOString() });
    cur = 'sent';
  }
  const t = nextStatus(cur, remote);
  if (t) {
    const stamp = t === 'sent' ? { sent_at: now.toISOString() } : { answered_at: now.toISOString() };
    await store.patchDocument(doc.id, { ...base, status: t, ...stamp });
  } else if (Object.keys(base).length) {
    await store.patchDocument(doc.id, base);
  }
  return t ?? cur;
}

export type DrainSummary = { done: number; retried: number; dead: number; errors: string[] };

export async function processOutbox(
  store: OutboxStore,
  providerFor: (orgId: string) => Promise<EdocProvider>,
  opts: { limit?: number; now?: () => Date; orgId?: string } = {},
): Promise<DrainSummary> {
  const now = opts.now ?? (() => new Date());
  const out: DrainSummary = { done: 0, retried: 0, dead: 0, errors: [] };
  const items = await store.claim(opts.limit ?? 50, now(), opts.orgId);
  for (const item of items) {
    try {
      const provider = await providerFor(item.org_id);
      const note = await runOne(store, provider, item, now());
      await store.markDone(item, note);
      out.done++;
    } catch (e) {
      const m = msg(e);
      out.errors.push(`${item.idempotency_key}: ${m}`);
      const attempts = item.attempts + 1;
      if (isRetryable(e) && attempts < MAX_ATTEMPTS) {
        await store.markRetry(item, m, new Date(now().getTime() + backoffMs(attempts)));
        out.retried++;
      } else {
        await store.markDead(item, m);
        out.dead++;
        if (item.op === 'send' && item.document_id && !isRetryable(e)) {
          const doc = await store.loadDocument(item.document_id);
          if (doc?.status === 'queued') await store.patchDocument(doc.id, { status: 'rejected', answer_note: tx('The provider did not accept it: {error}', { error: m }), answered_at: now().toISOString() });
        }
      }
      await store.log(item.org_id, { document_id: item.document_id, inbox_id: item.inbox_id, kind: 'error', detail: `${item.op}: ${m}` });
    }
  }
  return out;
}

async function runOne(store: OutboxStore, p: EdocProvider, item: OutboxItem, now: Date): Promise<string> {
  if (item.op === 'answer') {
    const inbox = item.inbox_id ? await store.loadInbox(item.inbox_id) : null;
    if (!inbox) return tx('no incoming document');
    const accept = item.payload.accept === true;
    const note = typeof item.payload.note === 'string' ? item.payload.note : null;
    const r = await p.answer(inbox.ettn, accept, note ?? undefined);
    const status = r.status === 'rejected' ? 'rejected' : 'accepted';
    await store.answerInbox(inbox.id, status, note);
    await store.log(item.org_id, { inbox_id: inbox.id, kind: 'answer', detail: r.message ?? status });
    return status;
  }

  const doc = item.document_id ? await store.loadDocument(item.document_id) : null;
  if (!doc) return tx('no document');

  if (item.op === 'send') {
    if (doc.status !== 'queued') return tx('already {status}', { status: doc.status });
    if (!doc.xml || !doc.number) throw Object.assign(new Error(tx('XML or number is missing.')), { retryable: false });
    const r = await p.send({ kind: doc.kind, ettn: doc.ettn, number: doc.number, xml: doc.xml, receiverId: doc.receiver_vkn, idempotencyKey: item.idempotency_key });
    const s = await moveTo(store, doc, r.status === 'processing' ? 'sent' : r.status, { provider: p.name, provider_ref: r.providerRef, answer_note: r.message ?? null }, now);
    await store.log(item.org_id, { document_id: doc.id, kind: 'sent', detail: r.message ?? s });
    return s;
  }

  if (item.op === 'status') {
    if (!['queued', 'sent'].includes(doc.status)) return tx('status {status}', { status: doc.status });
    if (doc.status === 'queued' && !doc.provider_ref) return tx('waiting to be sent');
    const r = await p.status(doc.kind, doc.ettn, doc.provider_ref ?? undefined);
    if (r.status === 'error') throw Object.assign(new Error(r.message ?? tx('Status check failed.')), { retryable: true });
    const s = await moveTo(store, doc, r.status, r.message ? { answer_note: r.message } : {}, now);
    await store.log(item.org_id, { document_id: doc.id, kind: 'status', detail: r.message ?? s });
    return s;
  }

  // cancel
  if (!['sent', 'accepted'].includes(doc.status)) return tx('cannot be cancelled ({status})', { status: doc.status });
  const reason = typeof item.payload.reason === 'string' && item.payload.reason.trim() ? item.payload.reason : tx('Cancelled by user');
  const r = await p.cancel(doc.kind, doc.ettn, reason);
  const s = await moveTo(store, doc, r.status, r.message ? { answer_note: r.message } : {}, now);
  await store.log(item.org_id, { document_id: doc.id, kind: 'cancel', detail: r.message ?? s });
  return s;
}
