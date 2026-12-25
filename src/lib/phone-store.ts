'use client';
// Records saved on the phone (IndexedDB) and their way to the server. A record keeps the id it got on the phone,
// so sending it again after a lost answer never writes it twice (0128).
import { createClient } from './supabase/client';

export type Kind = 'daily' | 'ncr' | 'receipt' | 'instruction' | 'ticket' | 'talk';
export type Result = { record: string | null; type: string; number: string | null; link: string; note: string; org: string };
export type Entry = {
  id: string; user: string; kind: Kind; title: string; data: Record<string, any>; photos: Blob[]; at: string;
  state: 'waiting' | 'refused' | 'sent'; error?: string; code?: string; result?: Result; photosSent: number;
};
export type Net = 'on' | 'off' | 'signin';

let opening: Promise<IDBDatabase> | null = null;
const open = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('imeceos-phone', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('queue', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { opening = null; no(r.error); };
}));
async function run<T>(store: 'kv' | 'queue', mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const t = (await open()).transaction(store, mode), r = f(t.objectStore(store));
  // Saved only once the transaction is complete, not when the request is accepted.
  return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => no(t.error ?? r.error); });
}
export const kvGet = <T,>(k: string) => run<T | undefined>('kv', 'readonly', (s) => s.get(k));
export const kvSet = (k: string, v: unknown) => run('kv', 'readwrite', (s) => s.put(v, k));
export const kvDel = (k: string) => run('kv', 'readwrite', (s) => s.delete(k));
export const put = (e: Entry) => run('queue', 'readwrite', (s) => s.put(e));
export const drop = (id: string) => run('queue', 'readwrite', (s) => s.delete(id));
export const entries = async () => (await run<Entry[]>('queue', 'readonly', (s) => s.getAll())).sort((a, b) => a.at.localeCompare(b.at));

/** On sign out the lists and half-written forms leave the phone; records not sent yet stay and wait for the same person. */
export async function clearPhone() { try { await run('kv', 'readwrite', (s) => s.clear()); } catch { /* no storage: nothing to clear */ } }

class Stop extends Error { constructor(public net: Net) { super(net); } }
async function post(body: unknown): Promise<any> {
  let r: Response;
  try { r = await fetch('/api/field', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) }); } catch { throw new Stop('off'); }
  if (r.status === 401 || r.redirected) throw new Stop('signin');
  const said = await r.text().catch(() => ''), plain = r.headers.get('content-type')?.startsWith('text/plain');
  let j: any = null;
  try { j = JSON.parse(said); } catch { /* a sentence or a page */ }
  if (r.ok && j) return j;
  // A sentence is a refusal too (a read-only account). Anything else: the server is unwell, keep waiting.
  if (r.status < 400 || r.status >= 500 || r.status === 429 || !(j?.error || (plain && said))) throw new Stop('off');
  throw Object.assign(new Error(j?.error ?? said.slice(0, 200)), { code: j?.code });
}

async function sendOne(e: Entry): Promise<Entry> {
  if (!e.result) { e = { ...e, result: await post({ id: e.id, kind: e.kind, data: e.data, at: e.at }) }; await put(e); }
  const { org, type, record } = e.result!;
  for (let i = e.photosSent; i < e.photos.length; i++) {
    const path = `${org}/${type}/${record}/${e.id}-${i}.jpg`, sb = createClient();
    const { error } = await sb.storage.from('attachments').upload(path, e.photos[i], { contentType: 'image/jpeg' });
    // "Already exists": it arrived last time and only the answer was lost.
    if (error && !/exists|duplicate/i.test(error.message)) {
      const st = Number((error as any).statusCode ?? (error as any).status);
      if (!(st >= 400 && st < 500)) throw new Stop('off');
      throw new Error(error.message);
    }
    await post({ photo: e.id, path, size: e.photos[i].size });
    e = { ...e, photosSent: i + 1 }; await put(e);
  }
  return { ...e, state: 'sent', photos: [], error: undefined, code: undefined };
}

let busy: Promise<Net> | null = null;
/** Sends what waits, oldest first. One sender at a time, also across open tabs. */
export function sendAll(user: string, changed: () => void): Promise<Net> {
  const work = async (): Promise<Net> => {
    for (const e of await entries()) {
      if (e.user !== user || e.state !== 'waiting') continue;
      try { await put(await sendOne(e)); } catch (x: any) {
        if (x instanceof Stop) return x.net;
        const now = (await entries()).find((q) => q.id === e.id) ?? e; // keeps the answer and the photos already sent
        await put({ ...now, state: 'refused', error: x.message, code: x.code });
      } finally { changed(); }
    }
    return 'on';
  };
  return (busy ??= (navigator.locks ? navigator.locks.request('imeceos-phone-send', work) : work()).finally(() => { busy = null; }) as Promise<Net>);
}

/** Phone cameras give 4–12 MB; 1600 px is enough to see the defect and sends on a weak connection. */
export async function shrink(f: Blob): Promise<Blob> {
  const b = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(b.width, b.height));
  const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error('photo'))), 'image/jpeg', 0.82));
}
