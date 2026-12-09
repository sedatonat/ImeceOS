import { createClient } from '@/lib/supabase/server';
import { csvResponse } from '@/lib/csv';

// RFP: tedarikçiye gönderilecek teklif isteme tablosu; fiyat ve teslim sütunları boş.
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new Response('Oturum yok', { status: 401 });
  const { data: mr } = await s.from('mr').select('number, title, ros_date').eq('id', params.id).single();
  const { data } = await s.from('mr_lines_r').select('*').eq('mr_id', params.id).eq('deleted', false).order('item_no');
  return csvResponse([
    ['TEKLİF İSTEME (RFP)', mr?.number, mr?.title], ['Teslim yeri', '', 'İstenen teslim (ROS)', mr?.ros_date], ['Teklif geçerlilik', '', 'Ödeme koşulu', ''], [],
    ['#', 'Tanım', 'Miktar', 'Birim', 'Tag', 'Çizim no', 'Not', 'Birim fiyat', 'Para', 'Teslim süresi (gün)', 'Marka / menşe', 'Açıklama'],
    ...(data ?? []).map((l: any) => [l.item_no, l.description, l.qty, l.unit, l.tag_no, l.drawing_no, l.notes, '', '', '', '', '']),
  ], `${mr?.number ?? 'RFP'}-RFP`);
}
