// The database returns at most 1,000 rows per request. This reads every row, page by page.
// Pass a function that builds the query; `key` is a unique column that keeps the page order stable.
export async function fetchAll<T = any>(build: () => any, key = 'id'): Promise<{ data: T[]; error: { message: string } | null }> {
  const size = 1000;
  const all: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await build().order(key).range(from, from + size - 1);
    if (error) return { data: all, error };
    all.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < size) return { data: all, error: null };
  }
}
