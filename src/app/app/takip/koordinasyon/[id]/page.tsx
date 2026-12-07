import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';

/** T-08: koordinasyon kartı görev olarak aktarıldı (tm_items.source = 'coord'); eski bağlantı yeni göreve gider. */
export default async function Moved({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const { data } = await supabase.from('tm_items').select('key').eq('source', 'coord').eq('source_ref', params.id).maybeSingle();
  redirect(data ? `/app/tasks/i/${data.key}` : '/app/tasks/spaces');
}
