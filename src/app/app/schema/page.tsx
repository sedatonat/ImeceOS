export default function Sema() {
  return (
    <div className="flex h-screen flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <p className="kicker">Şemalar ve kurul kararları</p>
        <a href="/api/schema" target="_blank" className="text-[12px] text-gold">Tam ekran aç ↗</a>
      </div>
      <iframe src="/api/schema" className="w-full flex-1 bg-white" title="ImeceOS şemaları" />
    </div>
  );
}
