import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** E-belge XML'i indir. Satır kuralları geçerli: görme yetkisi olmayan 404 alır. ?gelen=1 → gelen kutusu. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse('Giriş gerekli', { status: 401 });
  const inbox = new URL(req.url).searchParams.get('gelen') === '1';
  const { data } = inbox
    ? await s.from('edoc_inbox').select('number, ettn, xml').eq('id', params.id).maybeSingle()
    : await s.from('edoc_documents').select('number, ettn, xml').eq('id', params.id).maybeSingle();
  if (!data?.xml) return new NextResponse('XML yok: taslak belgenin XML\'i gönderimde üretilir.', { status: 404 });
  const name = `${(data.number ?? data.ettn).replace(/[^A-Za-z0-9-]/g, '')}.xml`;
  return new NextResponse(data.xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });
}
