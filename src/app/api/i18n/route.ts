import { TR } from '@/locales/tr/index';

// Turkish dictionary for the browser, built once and cached; the root layout loads it only for Turkish.
export const dynamic = 'force-static';

export function GET() {
  return new Response(`window.__TR=${JSON.stringify(TR)};`, {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}
