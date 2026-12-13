import { tx } from '@/lib/tx';
export default function Sema() {
  return (
    <div className="flex h-screen flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <p className="kicker">{tx('Diagrams and board decisions')}</p>
        <a href="/api/schema" target="_blank" className="text-[12px] text-gold">{tx('Open full screen ↗')}</a>
      </div>
      <iframe src="/api/schema" className="w-full flex-1 bg-white" title={tx('ImeceOS diagrams')} />
    </div>
  );
}
