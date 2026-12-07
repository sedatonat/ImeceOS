import Link from 'next/link';

export default function RutinNav({ at }: { at: string }) {
  const T: [string, string][] = [['/app/rutin', 'Bugün'], ['/app/rutin/uyum', 'Uyum oranı'], ['/app/rutin/sablonlar', 'Şablonlar'], ['/app/rutin/devir', 'İş devri (izin)']];
  return (
    <nav className="flex gap-1 border-b border-border px-6 pt-2 text-[13px]">
      {T.map(([h, l]) => <Link key={h} href={h} className={`-mb-px border-b-2 px-3 py-2 ${at === h ? 'border-gold text-gold' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </nav>
  );
}
