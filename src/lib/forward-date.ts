/** "2030-01-31" or "31.01.2030" (also with /) → ISO day; null when it is not a real date. */
export function readDay(s: string): string | null {
  const a = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s), b = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s);
  const [y, m, d] = a ? [a[1], a[2], a[3]] : b ? [b[3], b[2].padStart(2, '0'), b[1].padStart(2, '0')] : [];
  if (!y) return null;
  const iso = `${y}-${m}-${d}`, t = new Date(iso + 'T00:00:00Z');
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(iso) ? iso : null;
}
