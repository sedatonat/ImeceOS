import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

import { safeCell } from '@/lib/csv';
import { tx } from '@/lib/tx';
const esc = (v: any) => { const s = v === null || v === undefined ? '' : safeCell(String(v)); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Equipment CSV: kind=charges&p=YYYY-MM (internal hire) · kind=assets (fleet) · kind=docs (document status). Separator ";" (Excel TR). */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('Sign-in required'), { status: 401 });
  const kind = req.nextUrl.searchParams.get('kind') ?? 'assets', p = req.nextUrl.searchParams.get('p') ?? '';
  let head: string[] = [], rows: any[][] = [];
  if (kind === 'charges') {
    const { data } = await supabase.from('eq_charges').select('period, status, basis, qty_work, qty_standby, rate, rate_standby, fuel_lt, fuel_amount, amount, currency, wps_code, cost_code, projects(job_no), eq_assets(code, name)').eq('period', p);
    head = [tx('Period'), tx('Status'), tx('Project'), tx('Equipment'), tx('Item description'), 'WPS', tx('Cost code'), tx('Charge basis'), tx('Qty'), tx('Standby'), tx('Unit rate'), tx('Standby rate'), tx('Fuel lt'), tx('Fuel amount'), tx('Amount'), tx('Curr.')];
    rows = (data ?? []).map((c: any) => [c.period, c.status, c.projects?.job_no, c.eq_assets?.code, c.eq_assets?.name, c.wps_code, c.cost_code, c.basis, c.qty_work, c.qty_standby, c.rate, c.rate_standby, c.fuel_lt, c.fuel_amount, c.amount, c.currency]);
  } else if (kind === 'docs') {
    const { data } = await supabase.from('eq_doc_status').select('asset_id, doc_type, mandatory, number, issuer, expires_on, state');
    const { data: as } = await supabase.from('eq_assets').select('id, code, name');
    const A = Object.fromEntries((as ?? []).map((a: any) => [a.id, a]));
    head = [tx('Equipment'), tx('Item description'), tx('Certificate / document'), tx('Mandatory'), 'No', tx('Issued by'), tx('Expiry'), tx('Status')];
    rows = (data ?? []).map((d: any) => [A[d.asset_id]?.code, A[d.asset_id]?.name, d.doc_type, d.mandatory ? tx('yes') : '', d.number, d.issuer, d.expires_on, d.state]);
  } else {
    const { data } = await supabase.from('eq_assets').select('code, name, class_code, ownership, status, make, model, year, serial_no, plate, hour_meter, odometer, yard, location, purchase_cost, book_value, projects(job_no)').order('code');
    head = [tx('Code'), tx('Item description'), tx('Class'), tx('Ownership'), tx('Status'), tx('Project'), tx('Make'), 'Model', tx('Year'), tx('Serial'), tx('Plate'), tx('Meter'), 'Km', tx('Yard'), tx('Place'), tx('Acquired'), tx('Book value')];
    rows = (data ?? []).map((a: any) => [a.code, a.name, a.class_code, a.ownership, a.status, a.projects?.job_no, a.make, a.model, a.year, a.serial_no, a.plate, a.hour_meter, a.odometer, a.yard, a.location, a.purchase_cost, a.book_value]);
  }
  const body = '﻿' + [head, ...rows].map((r) => r.map(esc).join(';')).join('\n');
  return new NextResponse(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="equipment-${kind}${p ? '-' + p : ''}.csv"` } });
}
