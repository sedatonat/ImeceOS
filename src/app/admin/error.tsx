'use client';
import { tx } from '@/lib/tx';
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="p-10">
      <p className="kicker">{tx('Unexpected error')}</p>
      <h1 className="mt-2 text-xl font-semibold">{tx('This screen could not be opened.')}</h1>
      <p className="mt-2 text-sm text-muted">{tx('The action may not have been saved. Refresh the page and try again; if it persists, tell your administrator.')}</p>
      <div className="mt-4 flex gap-2"><button onClick={reset} className="btn-gold">{tx('Try again')}</button><a href="/app" className="btn-ghost">{tx('Back to module selection')}</a></div>
    </div>
  );
}
