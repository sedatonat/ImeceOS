'use client';
import { useEffect } from 'react';
import { tx } from '@/lib/tx';
import { reloadOnChunkError } from '@/lib/chunk-reload';
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reloadOnChunkError(error); }, [error]);
  return (
    <div className="p-10">
      <p className="kicker">{tx('Unexpected error')}</p>
      <h1 className="mt-2 text-xl font-semibold">{tx('This screen could not be opened.')}</h1>
      <p className="mt-2 text-sm text-muted">{tx('The action may not have been saved. Refresh the page and try again; if it persists, tell your administrator.')}</p>
      {error?.digest && <p className="mt-2 text-[12px] text-muted">{tx('Error code:')} <code>{error.digest}</code> {tx('(search Vercel › Logs with this code)')}</p>}
      <div className="mt-4 flex gap-2"><button onClick={reset} className="btn-gold">{tx('Try again')}</button><a href="/app" className="btn-ghost">{tx('Back to module selection')}</a></div>
    </div>
  );
}
