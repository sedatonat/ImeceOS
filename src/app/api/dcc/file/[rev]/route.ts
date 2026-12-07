import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Revizyon dosyası: RLS revizyonu görebilen kullanıcıya kısa ömürlü imzalı bağlantı verir. ?inline=1 tarayıcıda açar (önizleme).
export async function GET(req: NextRequest, { params }: { params: { rev: string } }) {
  const s = createClient();
  const { data: r } = await s.from('dc_revisions').select('storage_path, file_name, document_id').eq('id', params.rev).maybeSingle();
  if (!r?.storage_path) return new NextResponse('Dosya bulunamadı ya da erişiminiz yok', { status: 404 });
  const inline = req.nextUrl.searchParams.get('inline') === '1';
  const { data } = await s.storage.from('attachments').createSignedUrl(r.storage_path, 120, inline ? undefined : { download: r.file_name ?? true });
  if (!data) return new NextResponse('Erişim yok', { status: 403 });
  await s.from('dc_doc_events').insert({ document_id: r.document_id, revision_id: params.rev, event: inline ? 'viewed' : 'downloaded' });
  return NextResponse.redirect(data.signedUrl);
}
