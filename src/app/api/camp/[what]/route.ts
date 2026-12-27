import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { lastDay, MEAL_NAME, MEALS, monthOf, nights } from '@/lib/camp';
import { loadCamps, loadFirmMonth, loadPrices, loadSleepers, loadStays } from '@/lib/camp-server';
import { loadVendors } from '@/lib/completions-server';
import { fmtDay } from '@/lib/format';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { xlsx } from '@/lib/xlsx';

const file = (rows: (string | number | null)[][], sheet: string, widths: number[], name: string) => new NextResponse(new Uint8Array(xlsx(rows, sheet, widths)), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="camp.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`, 'cache-control': 'no-store' } });

/** Excel lists of the camp, read with the caller's own rights: `people` = who sleeps where today, `proof` = the nights and meals a firm is charged for. */
export async function GET(req: NextRequest, props: { params: Promise<{ what: string }> }) {
  const params = await props.params;
  const s = createClient(), q = req.nextUrl.searchParams, today = todayIst(), [camps, vendors] = await Promise.all([loadCamps(s), loadVendors(s)]), camp = camps.of(q.get('c'));
  if (!camp) return new NextResponse(tx('Not found'), { status: 404 });
  if (params.what === 'people') {
    const people = (await loadSleepers(s, camp.id)).sort((a, b) => a.room.localeCompare(b.room, 'tr', { numeric: true }) || a.bed - b.bed);
    return file([[tx('Room'), tx('Bed'), tx('Name'), tx('Firm'), tx('Personnel number'), tx('Job title'), tx('From'), tx('Until')], ...people.map((p) => [p.room, p.bed, p.person, p.vendor_id ? vendors.name(p.vendor_id) : tx('Our people'), p.reg_no, p.title, fmtDay(p.arrived_on ?? p.from_on), p.until_on ? fmtDay(p.until_on) : ''])], camp.name, [10, 7, 30, 30, 18, 24, 14, 14], `${camp.name} ${today}.xlsx`);
  }
  const vendor = q.get('v'), m = q.get('m');
  if (params.what !== 'proof' || !vendor || !/^\d{4}-\d{2}$/.test(m ?? '')) return new NextResponse(tx('Not found'), { status: 404 });
  const month = monthOf(`${m}-01`), [months, prices, stays] = await Promise.all([loadFirmMonth(s, camp.id, month), loadPrices(s, camp.id), loadStays(s, camp.id, vendor, month)]);
  const r = months.find((x) => x.vendor_id === vendor), price = (i: string) => Number(prices.find((p) => p.item === i)?.charge ?? 0);
  if (!r) return new NextResponse(tx('Not found'), { status: 404 });
  const rows: (string | number | null)[][] = [[tx('Name'), tx('From'), tx('Until'), tx('Nights')], ...stays.map((x) => ({ ...x, n: nights(x, month, today) })).filter((x) => x.n > 0).sort((a, b) => a.person.localeCompare(b.person, 'tr')).map((x) => [x.person, fmtDay(x.arrived_on), x.left_on ? fmtDay(x.left_on) : fmtDay(lastDay(month)), x.n]),
    [], [tx('What'), tx('Number'), tx('Price'), tx('Amount')], [tx('Nights'), r.nights, price('bed'), r.nights * price('bed')], [tx('Beds kept but empty'), r.empty_nights, price('bed'), r.empty_nights * price('bed')], ...MEALS.filter((k) => r[k]).map((k) => [MEAL_NAME[k], r[k], price(k), r[k] * price(k)]), [tx('To be charged'), null, null, r.amount]];
  return file(rows, m!, [34, 14, 14, 16], `${camp.name} ${vendors.name(vendor)} ${m}.xlsx`);
}
