import { createClient } from '@/lib/supabase/server';
import { csvResponse } from '@/lib/csv';
import { tx } from '@/lib/tx';

// RFP: request-for-quotation table to send to the vendor; price and delivery columns are blank.
export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new Response(tx('No session'), { status: 401 });
  const { data: mr } = await s.from('mr').select('number, title, ros_date').eq('id', params.id).single();
  const { data } = await s.from('mr_lines_r').select('*').eq('mr_id', params.id).eq('deleted', false).order('item_no');
  return csvResponse([
    [tx('REQUEST FOR PROPOSAL (RFP)'), mr?.number, mr?.title], [tx('Delivery location'), '', tx('Required delivery (ROS)'), mr?.ros_date], [tx('Quote validity'), '', tx('Payment terms'), ''], [],
    ['#', tx('Item description'), tx('Qty'), tx('Unit'), tx('Tag'), tx('Drawing no.'), tx('Note'), tx('Unit price'), tx('Ccy'), tx('Delivery time (days)'), tx('Make / origin'), tx('Description')],
    ...(data ?? []).map((l: any) => [l.item_no, l.description, l.qty, l.unit, l.tag_no, l.drawing_no, l.notes, '', '', '', '', '']),
  ], `${mr?.number ?? 'RFP'}-RFP`);
}
