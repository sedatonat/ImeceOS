import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { tx } from '@/lib/tx';

// Opens an attachment with a short-lived signed link (active users only; RLS checks).
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const supabase = createClient();
  const { data: a } = await supabase.from('attachments').select('storage_path, file_name').eq('id', params.id).maybeSingle();
  if (!a) return new NextResponse(tx('Not found'), { status: 404 });
  const { data } = await supabase.storage.from('attachments').createSignedUrl(a.storage_path, 60, { download: a.file_name });
  if (!data) return new NextResponse(tx('No access'), { status: 403 });
  return NextResponse.redirect(data.signedUrl);
}
