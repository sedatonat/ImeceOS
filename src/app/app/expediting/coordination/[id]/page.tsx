import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';

/** T-08: the coordination card was moved to tasks (tm_items.source = 'coord'); the old link goes to the new task. */
export default async function Moved(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data } = await supabase.from('tm_items').select('key').eq('source', 'coord').eq('source_ref', params.id).maybeSingle();
  redirect(data ? `/app/tasks/i/${data.key}` : '/app/tasks/spaces');
}
