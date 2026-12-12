import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

import { safeCell } from '@/lib/csv';
const esc = (v: any) => { const s = v === null || v === undefined ? '' : safeCell(String(v)); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Equipment CSV: kind=charges&p=YYYY-MM (iç kira) · kind=assets (filo) · kind=docs (belge durumu). Ayraç ";" (Excel TR). */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse('Giriş gerekli', { status: 401 });
  const kind = req.nextUrl.searchParams.get('kind') ?? 'assets', p = req.nextUrl.searchParams.get('p') ?? '';
  let head: string[] = [], rows: any[][] = [];
  if (kind === 'charges') {
    const { data } = await supabase.from('eq_charges').select('period, status, basis, qty_work, qty_standby, rate, rate_standby, fuel_lt, fuel_amount, amount, currency, wps_code, cost_code, projects(job_no), eq_assets(code, name)').eq('period', p);
    head = ['Dönem', 'Durum', 'Proje', 'Ekipman', 'Tanım', 'WPS', 'Maliyet kodu', 'Esas', 'Miktar', 'Bekleme', 'Oran', 'Bekleme oranı', 'Yakıt lt', 'Yakıt tutar', 'Tutar', 'PB'];
    rows = (data ?? []).map((c: any) => [c.period, c.status, c.projects?.job_no, c.eq_assets?.code, c.eq_assets?.name, c.wps_code, c.cost_code, c.basis, c.qty_work, c.qty_standby, c.rate, c.rate_standby, c.fuel_lt, c.fuel_amount, c.amount, c.currency]);
  } else if (kind === 'docs') {
    const { data } = await supabase.from('eq_doc_status').select('asset_id, doc_type, mandatory, number, issuer, expires_on, state');
    const { data: as } = await supabase.from('eq_assets').select('id, code, name');
    const A = Object.fromEntries((as ?? []).map((a: any) => [a.id, a]));
    head = ['Ekipman', 'Tanım', 'Belge', 'Zorunlu', 'No', 'Veren', 'Bitiş', 'Durum'];
    rows = (data ?? []).map((d: any) => [A[d.asset_id]?.code, A[d.asset_id]?.name, d.doc_type, d.mandatory ? 'evet' : '', d.number, d.issuer, d.expires_on, d.state]);
  } else {
    const { data } = await supabase.from('eq_assets').select('code, name, class_code, ownership, status, make, model, year, serial_no, plate, hour_meter, odometer, yard, location, purchase_cost, book_value, projects(job_no)').order('code');
    head = ['Kod', 'Tanım', 'Sınıf', 'Mülkiyet', 'Durum', 'Proje', 'Marka', 'Model', 'Yıl', 'Seri', 'Plaka', 'Sayaç', 'Km', 'Yard', 'Yer', 'Alım', 'Defter'];
    rows = (data ?? []).map((a: any) => [a.code, a.name, a.class_code, a.ownership, a.status, a.projects?.job_no, a.make, a.model, a.year, a.serial_no, a.plate, a.hour_meter, a.odometer, a.yard, a.location, a.purchase_cost, a.book_value]);
  }
  const body = '﻿' + [head, ...rows].map((r) => r.map(esc).join(';')).join('\n');
  return new NextResponse(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="equipment-${kind}${p ? '-' + p : ''}.csv"` } });
}
