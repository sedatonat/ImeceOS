import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/**
 * Komut paleti (⌘K) kayıt araması: MR, PO ve NCR numarasıyla kayda gider.
 * Okuma kullanıcının kendi oturumuyla yapılır; RLS görmediği kaydı döndürmez.
 */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ rows: [] }, { status: 401 });
  const q = (req.nextUrl.searchParams.get('q') ?? '').replace(/[%_\\,()*]/g, '').trim().slice(0, 40);
  if (q.length < 2) return NextResponse.json({ rows: [] });
  const like = `%${q}%`;
  const [mr, po, ncr] = await Promise.all([
    supabase.from('mr').select('id, number, title, status').ilike('number', like).order('created_at', { ascending: false }).limit(6),
    supabase.from('po').select('id, number, title, status').ilike('number', like).order('created_at', { ascending: false }).limit(6),
    supabase.from('ncr').select('id, number, title, status').ilike('number', like).order('created_at', { ascending: false }).limit(6),
  ]);
  const rows = [
    ...(mr.data ?? []).map((r: any) => ({ href: `/app/talepler/${r.id}`, kind: 'MR', number: r.number, title: r.title, status: r.status })),
    ...(po.data ?? []).map((r: any) => ({ href: `/app/siparisler/${r.id}`, kind: 'PO', number: r.number, title: r.title, status: r.status })),
    ...(ncr.data ?? []).map((r: any) => ({ href: `/app/saha/ncr/${r.id}`, kind: 'NCR', number: r.number, title: r.title, status: r.status })),
  ];
  return NextResponse.json({ rows }, { headers: { 'cache-control': 'no-store' } });
}
