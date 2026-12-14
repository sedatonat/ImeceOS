// Project names are data in one language; with the English interface the English names (0091) are shown instead.
// Done where rows are read, so every screen follows without its own code. Only whole values are replaced.
export type NamePair = [string, string];

export function localizeJson(json: string, pairs: NamePair[]) {
  return pairs.reduce((s, [from, to]) => s.split(JSON.stringify(from)).join(JSON.stringify(to)), json);
}

const SOURCES = [['projects', 'name,name_en,group_name,group_name_en'], ['lg_project', 'name,name_en']];

/** A fetch for the Supabase client: translates names in data responses when `english()` is true. */
export function localizedFetch(english: () => boolean): typeof fetch {
  let pairs: Promise<NamePair[]> | undefined; // read once per client
  const load = async (base: string, headers: HeadersInit | undefined) => {
    const h = new Headers(headers);
    ['content-type', 'prefer', 'range', 'accept'].forEach((k) => h.delete(k));
    const found: NamePair[] = [];
    for (const [table, columns] of SOURCES) {
      const res = await fetch(`${base}/rest/v1/${table}?select=${columns}`, { headers: h, cache: 'no-store' });
      if (!res.ok) continue; // columns not there yet, or no access
      for (const r of (await res.json()) as Record<string, string | null>[]) {
        if (r.name && r.name_en) found.push([r.name, r.name_en]);
        if (r.group_name && r.group_name_en) found.push([r.group_name, r.group_name_en]);
      }
    }
    return [...new Map(found)];
  };
  return async (input, init) => {
    const res = await fetch(input, init);
    const url = String(input instanceof Request ? input.url : input);
    const at = url.indexOf('/rest/v1/');
    if (at < 0 || !res.ok || res.status === 204 || !english() || !res.headers.get('content-type')?.includes('json')) return res;
    try {
      const list = await (pairs ??= load(url.slice(0, at), init?.headers));
      if (!list.length) return res;
      const headers = new Headers(res.headers);
      headers.delete('content-length');
      headers.delete('content-encoding');
      return new Response(localizeJson(await res.clone().text(), list), { status: res.status, statusText: res.statusText, headers });
    } catch {
      return res;
    }
  };
}
