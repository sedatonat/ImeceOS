import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { findWords } from '@/lib/find-words';

/**
 * Command palette (⌘K) record search: jump to a record by MR, PO or NCR number.
 * Reading uses the user's own session; RLS never returns records they cannot see.
 */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ rows: [] }, { status: 401 });
  const q = (req.nextUrl.searchParams.get('q') ?? '').replace(/[%_\\,()*]/g, '').trim().slice(0, 40);
  if (q.length < 2) return NextResponse.json({ rows: [] });
  const [mr, po, ncr] = await Promise.all([
    findWords(supabase.from('mr').select('id, number, title, status'), q, ['number', 'title']).order('created_at', { ascending: false }).limit(6),
    findWords(supabase.from('po').select('id, number, title, status'), q, ['number', 'title']).order('created_at', { ascending: false }).limit(6),
    findWords(supabase.from('ncr').select('id, number, title, status'), q, ['number', 'title']).order('created_at', { ascending: false }).limit(6),
  ]);
  const rows = [
    ...(mr.data ?? []).map((r: any) => ({ href: `/app/requisitions/${r.id}`, kind: 'MR', number: r.number, title: r.title, status: r.status })),
    ...(po.data ?? []).map((r: any) => ({ href: `/app/orders/${r.id}`, kind: 'PO', number: r.number, title: r.title, status: r.status })),
    ...(ncr.data ?? []).map((r: any) => ({ href: `/app/site/ncr/${r.id}`, kind: 'NCR', number: r.number, title: r.title, status: r.status })),
  ];
  return NextResponse.json({ rows }, { headers: { 'cache-control': 'no-store' } });
}
