import { cache } from 'react';
import { cookies } from 'next/headers';
import { DID, metRows, note, readDid, writeOf } from '../did';
import { humanError } from '../fail';
import { sentHeader } from '../request';

const probe = cache(() => ({}));
/** While a page is drawn `cache` hands out the same object again; an action runs outside of that. */
const drawing = () => probe() === probe();
const inAction = () => !drawing() && sentHeader('next-action') !== undefined;

/** Notes what the writes of an action did, for the answer the person sees (lib/did.ts). Reads, pages and the interface for programs pass untouched. */
export function noted(f: typeof fetch): typeof fetch {
  return async (input, init) => {
    const w = writeOf(input instanceof Request ? input.url : String(input), init?.method);
    if (!w || !inAction()) return f(input, init);
    if (w.counted) {
      const h = new Headers(init?.headers), prefer = h.get('prefer') ?? '';
      if (!prefer.includes('count=')) h.set('prefer', [prefer, 'count=exact'].filter(Boolean).join(','));
      init = { ...init, headers: h };
    }
    const res = await f(input, init);
    const no = res.ok ? null : await res.clone().json().catch(() => ({ message: res.statusText }));
    try {
      const jar = await cookies();
      jar.set(DID, JSON.stringify(note(readDid(jar.get(DID)?.value), w, { ok: res.ok, rows: w.counted ? metRows(res.headers.get('content-range')) : null, code: no?.code, message: no && humanError(no) })), { path: '/', maxAge: 30, sameSite: 'lax' });
    } catch { /* the answer is on its way already */ }
    return res;
  };
}
