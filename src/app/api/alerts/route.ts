import { NextResponse, type NextRequest } from 'next/server';
import { ALERT_PARTS, type AlertLine } from '@/lib/alert-parts';
import { alertCenter, type Alert } from '@/lib/alerts';
import { ask, shared, watched } from '@/lib/supabase/fetch';
import { createClient } from '@/lib/supabase/server';
import { tx } from '@/lib/tx';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** The alert centre, one line per part as soon as that part is read (NDJSON). `first`: the alert to read first; `parts`: only these parts, for "Try again". */
export async function GET(req: NextRequest) {
  // Heavy sums, one after the other over the whole company: on a small database server more than three at a time only slow each other down until they are cut off.
  const reads = shared(ask(3)), { data: { user } } = await createClient(reads).auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const q = req.nextUrl.searchParams, first = q.get('first') ?? '', only = q.get('parts')?.split(',').map(Number);
  const todo = ALERT_PARTS.map((keys, part) => ({ part, keys })).filter((p) => !only || only.includes(p.part)).sort((a, b) => Number(b.keys.includes(first)) - Number(a.keys.includes(first)));
  const read = async ({ part, keys }: (typeof todo)[number]): Promise<AlertLine> => {
    let lost = false;
    const alerts = await alertCenter(createClient(watched(reads, () => { lost = true; })), keys).catch(() => { lost = true; return [] as Alert[]; });
    return { part, alerts: alerts.filter((a) => keys.includes(a.key)), lost };
  };
  let gone = false;
  const lines = new ReadableStream({
    async start(out) {
      const text = new TextEncoder(), send = (l: AlertLine) => { if (!gone) out.enqueue(text.encode(JSON.stringify(l) + '\n')); };
      const again: typeof todo = [];
      const lane = async () => { for (let p = todo.shift(); p && !gone; p = todo.shift()) { const l = await read(p); if (l.lost) again.push(p); else send(l); } };
      await Promise.all([lane(), lane()]);
      for (const p of again) if (!gone) send(await read(p)); // when the database was too busy, a second try alone often works
      if (!gone) out.close();
    },
    cancel() { gone = true; },
  });
  return new Response(lines, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
}
