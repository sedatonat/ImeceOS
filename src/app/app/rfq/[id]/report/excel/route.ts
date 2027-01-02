import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sheet, type AuctionBoard } from '@/lib/auction-board';
import { fmtDateTimeS } from '@/lib/format';
import { xlsx } from '@/lib/xlsx';
import { tx } from '@/lib/tx';

/** Every price of an auction as an Excel file. The database gives it only to people who may see prices. */
export async function GET(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const { data } = await supabase.rpc('rfq_auction_board', { p_id: req.nextUrl.searchParams.get('ihale') }), b = data as AuctionBoard | null;
  if (!b) return new NextResponse(tx('Record not found'), { status: 404 });
  return new NextResponse(new Uint8Array(xlsx(sheet(b, fmtDateTimeS), tx('Prices'), [20, 34, 30, 8, 16, 8, 14, 40])), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="${b.auction.number}.xlsx"` } });
}
