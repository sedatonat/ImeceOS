import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Ek dosyayı kısa ömürlü imzalı bağlantıyla açar (yalnız aktif kullanıcı; RLS kontrol eder).
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const supabase = createClient();
  const { data: a } = await supabase.from('attachments').select('storage_path, file_name').eq('id', params.id).maybeSingle();
  if (!a) return new NextResponse('Bulunamadı', { status: 404 });
  const { data } = await supabase.storage.from('attachments').createSignedUrl(a.storage_path, 60, { download: a.file_name });
  if (!data) return new NextResponse('Erişim yok', { status: 403 });
  return NextResponse.redirect(data.signedUrl);
}
