import { tx } from '@/lib/tx';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Download e-document XML. Row rules apply: without view permission you get 404. ?gelen=1 → inbox. */
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse(tx('Sign-in required'), { status: 401 });
  const inbox = new URL(req.url).searchParams.get('gelen') === '1';
  const { data } = inbox
    ? await s.from('edoc_inbox').select('number, ettn, xml').eq('id', params.id).maybeSingle()
    : await s.from('edoc_documents').select('number, ettn, xml').eq('id', params.id).maybeSingle();
  if (!data?.xml) return new NextResponse(tx('No XML: the XML of a draft document is generated when sent.'), { status: 404 });
  const name = `${(data.number ?? data.ettn).replace(/[^A-Za-z0-9-]/g, '')}.xml`;
  return new NextResponse(data.xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });
}
