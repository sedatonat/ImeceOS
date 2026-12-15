// The database returns at most 1,000 rows per request. This reads every row, page by page.
// Pass a function that builds the query; `key` is a unique column that keeps the page order stable.
export async function fetchAll<T = any>(build: () => any, key = 'id'): Promise<{ data: T[]; error: { message: string } | null }> {
  const size = 1000;
  const all: T[] = [];
  const page = (n: number) => build().order(key).range(n * size, (n + 1) * size - 1);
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
