import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { tx } from '@/lib/tx';

// Revision file: gives a short-lived signed link to users who can see the revision under RLS. ?inline=1 opens in the browser (preview).
export async function GET(req: NextRequest, props: { params: Promise<{ rev: string }> }) {
  const params = await props.params;
  const s = createClient();
  const { data: r } = await s.from('dc_revisions').select('storage_path, file_name, document_id').eq('id', params.rev).maybeSingle();
  const back = (path: string, message: string) => NextResponse.redirect(new URL(`/app/dcc/documents${path}?hata=${encodeURIComponent(message)}`, req.url));
  if (!r) return back('', tx('File not found or you do not have access'));
  if (!r.storage_path) return back(`/${r.document_id}`, tx('This revision has no file: only its name was entered.'));
  const inline = req.nextUrl.searchParams.get('inline') === '1';
  const { data } = await s.storage.from('attachments').createSignedUrl(r.storage_path, 120, inline ? undefined : { download: r.file_name ?? true });
  if (!data) return new NextResponse(tx('No access'), { status: 403 });
  await s.from('dc_doc_events').insert({ document_id: r.document_id, revision_id: params.rev, event: inline ? 'viewed' : 'downloaded' });
  return NextResponse.redirect(data.signedUrl);
}
