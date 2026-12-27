import { createClient } from '@/lib/supabase/server';
import { csvResponse, LINE_HEAD } from '@/lib/csv';
import { tx } from '@/lib/tx';

export async function GET(_: Request, props: { params: Promise<{ type: string; id: string }> }) {
  const params = await props.params;
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new Response(tx('No session'), { status: 401 });
  if (params.type === 'durum') {
    const { data } = await s.from('v_mr_lines').select('*').eq('mr_id', params.id).order('item_no');
    return csvResponse([['MR', '#', tx('Rev'), tx('Item description'), tx('Qty'), tx('Unit'), 'RFQ', tx('Ordered'), tx('Remaining'), tx('Deleted')], ...(data ?? []).map((l: any) => [l.mr_number, l.item_no, l.rev, l.description, l.qty, l.unit, l.rfq_qty, l.ordered_qty, l.deleted ? 0 : l.qty - l.ordered_qty, l.deleted ? tx('Yes') : ''])], tx('ImeceOS-item-status'));
  }
  const t = params.type === 'po' ? 'po' : 'mr';
  const { data: doc } = await s.from(t).select('number, currency').eq('id', params.id).single();
  const { data } = await s.from(t === 'mr' ? 'mr_lines_r' : 'po_lines_r').select('*').eq(`${t}_id`, params.id).eq('deleted', false).order('item_no');
  return csvResponse([LINE_HEAD(t), ...(data ?? []).map((l: any) => [l.item_no, l.description, l.qty, l.unit, l.material_type, l.stock_code, l.cost_code, l.wps_code, t === 'mr' ? l.est_unit_price : l.unit_price, t === 'mr' ? l.currency : doc?.currency, l.ros_date, l.tag_no, l.drawing_no, l.manufacturer, l.notes])], `${doc?.number ?? t}-kalemler`);
}
