import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isPriced, offerLine, offerTotal } from '@/lib/tender';
import { loadItems, loadTender } from '@/lib/tender-server';
import { xlsx } from '@/lib/xlsx';
import { tx } from '@/lib/tx';

/** The offer as an Excel file: what the client sees, without our costs. */
export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const t = await loadTender(supabase, params.id);
  if (!t) return new NextResponse(tx('Record not found'), { status: 404 });
  const items = await loadItems(supabase, t.id);
  const rows: (string | number)[][] = [[tx('No.'), tx('Section'), tx('Description'), tx('Unit'), tx('Quantity'), tx('Unit price'), `${tx('Amount')} (${t.currency})`],
    ...items.map((i) => { const o = offerLine(i, t), p = isPriced(i); return [i.code ?? '', i.section ?? '', i.description, i.unit ?? '', Number(i.qty), p ? o.price : '', p ? o.amount : '']; }), ['', '', tx('Total, without VAT'), '', '', '', offerTotal(items, t)]];
  return new NextResponse(new Uint8Array(xlsx(rows, tx('Offer'), [8, 24, 60, 8, 12, 14, 18])), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="ImeceOS-offer-${t.id.slice(0, 8)}.xlsx"` } });
}
