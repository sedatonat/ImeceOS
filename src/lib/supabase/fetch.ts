// How the Supabase clients talk to the database: a few requests at a time, lists read to their end, and filters too long for one address asked in parts.

/** Most rows the database sends in one answer (Supabase's default). */
export const PAGE = 1000;
/** Longest address sent in one piece. Supabase refuses somewhere above 21,000 characters, which is about 550 record ids in a filter. */
export const ADDRESS = 12_000;

/** Lets at most `max` requests of one page run at the same time; the others wait for their turn.
 *  A screen that asks for a hundred things at once does not get them sooner: it fills the few connections of the database, and everybody else waits behind it. */
export function gentle(f: typeof fetch, max = 6): typeof fetch {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (input, init) => {
    if (running >= max) await new Promise<void>((go) => waiting.push(go));
    else running++;
    try {
      return await f(input, init);
    } finally {
      const next = waiting.shift(); // hands its place over, so `running` stays as it is
      if (next) next();
      else running--;
    }
  };
}

const rows = (res: Response) => { const m = res.headers.get('content-range')?.match(/^(\d+)-(\d+)\/(\d+|\*)$/); return m ? { n: +m[2] - +m[1] + 1, total: m[3] === '*' ? null : +m[3] } : null; };

/** A list asked for without a limit is meant to be complete, but the database stops at 1,000 rows and says nothing.
 *  When an answer stops at exactly that many rows, the list is read again in a fixed order, page by page to its end (or to the limit the caller named).
 *  Reads of one record, short lists and lists the caller pages through itself pass untouched. */
export function wholeLists(f: typeof fetch): typeof fetch {
  return async (input, init) => {
    const res = await f(input, init);
    if (!res.ok || typeof input !== 'string' && !(input instanceof URL) || (init?.method ?? 'GET') !== 'GET' || !String(input).includes('/rest/v1/')) return res;
    const url = new URL(String(input)), q = url.searchParams, headers = new Headers(init?.headers), limit = q.has('limit') ? Number(q.get('limit')) : Infinity;
    if (limit <= PAGE || q.has('offset') || headers.has('range') || rows(res)?.n !== PAGE || !res.headers.get('content-type')?.includes('application/json')) return res;
    const asked = q.get('order'), first = (JSON.parse(await res.clone().text()) as Record<string, unknown>[])[0];
    // Pages only fit together when the order leaves no ties. Without an `id` to settle them, all plain columns do: rows equal in every one of them are interchangeable.
    const plain = Object.keys(first).filter((k) => first[k] === null || typeof first[k] !== 'object');
    for (const ties of [['id'], plain]) {
      const pages: string[] = [];
      q.set('order', [asked, ...ties].filter(Boolean).join(','));
      const page = (i: number) => { const u = new URL(url); u.searchParams.set('offset', String(i * PAGE)); u.searchParams.set('limit', String(Math.min(PAGE, limit - i * PAGE))); return f(u.toString(), init); };
      const last = Math.ceil(Math.min(rows(res)!.total ?? Infinity, limit) / PAGE);
      let n = 0, failed = false;
      // The first page alone tells whether this order works; then three at a time until a page is not full.
      for (let next = 0, batch = 1, full = true; full && !failed && next < last; next += batch, batch = 3) {
        for (const r of await Promise.all(Array.from({ length: Math.min(batch, last - next) }, (_, i) => page(next + i)))) {
          const got = r.ok || r.status === 416 ? rows(r)?.n ?? 0 : -1;
          if (got < 0) { failed = true; break; }
          if (got && full) pages.push((await r.text()).trim().slice(1, -1));
          if (full) n += got;
          if (got < PAGE) full = false;
        }
      }
      if (failed) continue;
      const h = new Headers(res.headers);
      ['content-length', 'content-encoding', 'content-range'].forEach((k) => h.delete(k));
      h.set('content-range', `0-${n - 1}/${rows(res)!.total ?? '*'}`);
      return new Response(`[${pages.join(',')}]`, { status: 200, headers: h });
    }
    console.warn(`A list was cut at ${PAGE} rows and could not be read to its end: ${url.pathname.split('/').pop()}`);
    return res;
  };
}

const byOrder = (order: string) => {
  const keys = order.split(',').map((x) => x.split('.')).filter(([k]) => /^\w+$/.test(k)).map(([k, ...o]) => ({ k, down: o.includes('desc') ? -1 : 1, empty: o.includes('nullsfirst') || (o.includes('desc') && !o.includes('nullslast')) ? -1 : 1 }));
  return (a: any, b: any) => {
    for (const { k, down, empty } of keys) {
      const x = a[k] ?? null, y = b[k] ?? null;
      if (x === y) continue;
      if (x === null || y === null) return x === null ? empty : -empty;
      return (x < y ? -1 : 1) * down;
    }
    return 0;
  };
};

/** A filter with hundreds of values (`.in('id', ids)`) does not fit into one address: the database refuses, and a page that does not look at the error shows nothing.
 *  Such a reading is asked for in parts and put together again, in the order and up to the limit the caller named. */
export function longFilters(f: typeof fetch): typeof fetch {
  return async (input, init) => {
    const method = init?.method ?? 'GET', text = String(input);
    if (text.length <= ADDRESS || input instanceof Request || (method !== 'GET' && method !== 'HEAD') || !text.includes('/rest/v1/')) return f(input, init);
    const url = new URL(text), q = url.searchParams, [key, list] = [...q].filter(([, v]) => v.startsWith('in.(')).sort((a, b) => b[1].length - a[1].length)[0] ?? [];
    if (!key || !list || q.has('offset') || q.getAll(key).length > 1) return f(input, init);
    const values = [...new Set(list.slice(4, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g) ?? [])], part = (v: string[]) => { const u = new URL(url); u.searchParams.set(key, `in.(${v.join(',')})`); return u.toString(); };
    const each = Math.floor(values.length / Math.ceil(text.length / ADDRESS)), parts = Array.from({ length: Math.ceil(values.length / Math.max(1, each)) }, (_, i) => part(values.slice(i * each, (i + 1) * each)));
    if (each < 1) return f(input, init);
    const got = await Promise.all(parts.map((u) => f(u, init))), bad = got.find((r) => !r.ok);
    if (bad) return bad;
    const headers = new Headers(got[0].headers), totals = got.map((r) => rows(r)?.total ?? (Number(r.headers.get('content-range')?.match(/\/(\d+)$/)?.[1] ?? NaN))), total = totals.some(Number.isNaN) ? '*' : totals.reduce((a, b) => a + b, 0);
    ['content-length', 'content-encoding'].forEach((k) => headers.delete(k));
    if (method === 'HEAD') { headers.set('content-range', `*/${total}`); return new Response(null, { status: 200, headers }); }
    let all = (await Promise.all(got.map((r) => r.json()))).flat();
    if (q.has('order')) all.sort(byOrder(q.get('order')!));
    if (q.has('limit')) all = all.slice(0, Number(q.get('limit')));
    headers.set('content-range', `${all.length ? `0-${all.length - 1}` : '*'}/${total}`);
    return new Response(JSON.stringify(all), { status: 200, headers });
  };
}

/** Asks the same question of one page only once: the parts of a long screen read the same projects, people and settings again and again. For clients that read and never write. */
export function shared(f: typeof fetch): typeof fetch {
  const got = new Map<string, Promise<{ status: number; headers: Headers; text: string }>>();
  return async (input, init) => {
    const h = new Headers(init?.headers), key = [init?.method ?? 'GET', String(input), init?.body ?? '', h.get('accept'), h.get('prefer'), h.get('range')].join('\n');
    if (!got.has(key)) {
      const one = f(input, init).then(async (r) => ({ status: r.status, headers: r.headers, text: await r.text() }));
      got.set(key, one);
      one.then((r) => { if (r.status >= 500) got.delete(key); }, () => got.delete(key)); // a failed reading may be asked again
    }
    const r = await got.get(key)!, headers = new Headers(r.headers);
    ['content-length', 'content-encoding'].forEach((k) => headers.delete(k));
    return new Response(init?.method === 'HEAD' || r.status === 204 ? null : r.text, { status: r.status, headers });
  };
}

/** Tells when a reading did not come back (too slow, connection lost). Most screens treat such a reading as an empty list; where a missing number would read as "nothing to do", the screen must know. */
export function watched(f: typeof fetch, lost: () => void): typeof fetch {
  return async (input, init) => {
    try {
      const r = await f(input, init);
      if (r.status >= 500) lost();
      return r;
    } catch (e) {
      lost();
      throw e;
    }
  };
}

/** The usual rules for every client: a few at a time, whole lists, long filters. */
export const ask = (max?: number): typeof fetch => longFilters(wholeLists(gentle((...a) => fetch(...a), max)));
