import { tx } from '@/lib/tx';

/** An address outside the program (no menu here). */
export default function NotFound() {
  return (
    <div className="p-10">
      <h1 className="text-xl font-semibold">{tx('There is no such page or record.')}</h1>
      <a href="/app" className="btn-gold mt-4 inline-block">{tx('Open ImeceOS')}</a>
    </div>
  );
}
