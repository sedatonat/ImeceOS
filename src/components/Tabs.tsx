import Link from 'next/link';
/** In-record tabs: underlined, scroll horizontally on phones (U-09). */
export default function Tabs({ base, tabs, cur, keep }: { base: string; tabs: [string, string][]; cur: string; keep?: Record<string, string | undefined> }) {
  const q = (k: string) => {
    const p = new URLSearchParams();
    Object.entries(keep ?? {}).forEach(([a, b]) => b && p.set(a, b));
    p.set('sekme', k);
    return `${base}?${p.toString()}`;
  };
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-border px-4 sm:px-6">
      {tabs.map(([k, l]) => (
        <Link key={k} href={q(k)} scroll={false} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] transition ${k === cur ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>
      ))}
    </nav>
  );
}
