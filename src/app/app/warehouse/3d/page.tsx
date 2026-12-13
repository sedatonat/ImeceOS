import Link from 'next/link';

// 3D ambar · harita · tasarımcı · SKT raporu. Telefonda “Tam ekran” ile açılması önerilir.
export default function Ambar3D() {
  return (
    <div className="flex h-screen flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-6 py-3">
        <div>
          <p className="kicker">Ambar · 3D, harita ve tasarımcı</p>
          <p className="text-[12px] text-muted">Örnek veri: 10 ambar tasarımı. Lokasyon standardı SITE-WH-ZN-AA-RR-LL-BB.</p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/app/warehouse" className="text-[12px] text-muted">← Ambar</Link>
          <a href="/api/warehouse3d" className="btn-ghost">Tam ekran aç ↗</a>
        </div>
      </div>
      <iframe src="/api/warehouse3d#harita" className="w-full flex-1 bg-white" title="ImeceOS 3D ambar" allow="fullscreen; clipboard-write" />
    </div>
  );
}
