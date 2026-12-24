// The database returns at most 1,000 rows per request. This reads every row, page by page.
// Pass a function that builds the query; `key` is a unique column that keeps the page order stable, null for a database function that puts its rows in a fixed order itself.
// Plain table reads are completed by lib/supabase/fetch.ts as well; functions with rows are not, so those that can grow need this.
export async function fetchAll<T = any>(build: () => any, key: string | null = 'id'): Promise<{ data: T[]; error: { message: string } | null }> {
  const size = 1000;
  const all: T[] = [];
  const page = (n: number) => { const q = build(); return (key ? q.order(key) : q).range(n * size, (n + 1) * size - 1); };
  // The first page alone (most lists end there), then four at a time.
  for (let next = 0, batch = 1; ; next += batch, batch = 4) {
    const results = await Promise.all(Array.from({ length: batch }, (_, i) => page(next + i)));
    for (const { data, error } of results) {
      if (error) return { data: all, error };
      all.push(...((data ?? []) as T[]));
      if ((data?.length ?? 0) < size) return { data: all, error: null };
    }
  }
}
