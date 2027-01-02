'use client';
import { useEffect } from 'react';
import { reloadOnChunkError } from '@/lib/chunk-reload';
import './globals.css';

// Last-resort error screen (errors outside the /app error boundary, e.g. the root layout).
// Rendered without the app's layout, so it carries its own html/body and plain bilingual text.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reloadOnChunkError(error); }, [error]);
  return (
    <html lang="en">
      <body className="bg-canvas text-ink">
        <div className="p-10">
          <h1 className="text-xl font-semibold">Something went wrong · Bir sorun oluştu</h1>
          <p className="mt-2 text-sm text-muted">Refresh the page; if a new version was just released this loads it. · Sayfayı yenileyin; yeni bir sürüm yayınlandıysa bu onu yükler.</p>
          {error?.digest && <p className="mt-2 text-[12px] text-muted"><code>{error.digest}</code></p>}
          {/* Shows the real error so a first-visit crash can be reported from a phone screenshot */}
          {(error?.name || error?.message) && <p className="mt-2 break-words text-[12px] text-muted"><code>{[error.name, error.message].filter(Boolean).join(': ').slice(0, 300)}</code></p>}
          <div className="mt-4 flex gap-2">
            <button onClick={() => window.location.reload()} className="btn-gold">Refresh · Yenile</button>
            <button onClick={reset} className="btn-ghost">Try again · Tekrar dene</button>
          </div>
        </div>
      </body>
    </html>
  );
}
