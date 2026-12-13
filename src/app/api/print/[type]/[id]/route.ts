import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const e = (v: any) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const nf = (v: any, d = 2) => (v == null ? '' : Number(v).toLocaleString('tr-TR', { maximumFractionDigits: d }));
const page = (title: string, head: string, cols: string[], rows: any[][], foot = '') => `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${e(title)}</title>
<style>body{font:12px/1.45 -apple-system,Segoe UI,Arial,sans-serif;color:#111;margin:28px}h1{font-size:18px;margin:0 0 4px}.k{color:#666;font-size:11px;text-transform:uppercase;letter-spacing:.12em}
.g{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0;border:1px solid #ddd;padding:10px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #ccc;padding:5px 7px;text-align:left}th{background:#f3f3f3;font-size:11px}
.r{text-align:right}.s{margin-top:40px;display:grid;grid-template-columns:repeat(3,1fr);gap:24px}.s div{border-top:1px solid #333;padding-top:4px;font-size:11px}@media print{button{display:none}}</style></head>
<body><button onclick="print()" style="float:right">Yazdır</button><p class="k">ImeceOS</p><h1>${e(title)}</h1>${head}
<table><thead><tr>${cols.map((c) => `<th>${e(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v) => `<td${typeof v === 'number' ? ' class="r"' : ''}>${typeof v === 'number' ? nf(v, 4) : e(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>${foot}
<div class="s"><div>Hazırlayan</div><div>Kontrol</div><div>Onay</div></div></body></html>`;
const grid = (o: Record<string, any>) => `<div class="g">${Object.entries(o).map(([k, v]) => `<div><div class="k">${e(k)}</div>${e(v ?? '—')}</div>`).join('')}</div>`;

export async function GET(_: NextRequest, { params }: { params: { type: string; id: string } }) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse('Oturum yok', { status: 401 });
  let html = '';
  if (params.type === 'po') {
    const { data: po } = await s.from('po').select('*, vendors(name, tax_no, country), projects(job_no, name)').eq('id', params.id).single();
    const [{ data: ls }, { data: pl }] = await Promise.all([s.from('po_lines_r').select('*').eq('po_id', params.id).eq('deleted', false).order('item_no'), s.from('po_payment_plan').select('*').eq('po_id', params.id).order('due_date')]);
    const net = (ls ?? []).reduce((a, l) => a + Number(l.qty) * Number(l.unit_price), 0);
    const vat = (ls ?? []).reduce((a, l) => a + Number(l.qty) * Number(l.unit_price) * Number(l.vat_pct) / 100, 0);
    html = page(`Satın alma siparişi ${po.number} · Rev ${po.rev}`, grid({ Proje: `${po.projects?.job_no} ${po.projects?.name}`, Tedarikçi: po.vendors?.name, 'Vergi no': po.vendors?.tax_no, 'Teslim şekli': po.incoterms, Para: po.currency, Durum: po.status, Başlık: po.title, Şablon: po.print_template ?? 'standart' }),
      ['#', 'Tanım', 'Miktar', 'Birim', 'Birim fiyat', 'KDV %', 'Tutar', 'WPS'], (ls ?? []).map((l) => [nf(l.item_no), l.description, Number(l.qty), l.unit, Number(l.unit_price), Number(l.vat_pct), Math.round(Number(l.qty) * Number(l.unit_price) * 100) / 100, l.wps_code]),
      `<p class="r"><b>Net ${nf(net)} · KDV ${nf(vat)} · Toplam ${nf(net + vat)} ${e(po.currency)}</b></p><p class="k">Ödeme planı</p><table>${(pl ?? []).map((p) => `<tr><td>${e(p.description)}</td><td>${e(p.pay_type)}</td><td>${e(p.due_date)}</td><td class="r">${nf(p.amount)}</td></tr>`).join('')}</table>${po.remarks ? `<p>${e(po.remarks)}</p>` : ''}`);
  } else if (params.type === 'mr') {
    const { data: mr } = await s.from('mr').select('*, projects(job_no, name)').eq('id', params.id).single();
    const { data: ls } = await s.from('mr_lines_r').select('*').eq('mr_id', params.id).eq('deleted', false).order('item_no');
    html = page(`Malzeme talebi ${mr.number} · Rev ${mr.rev}`, grid({ Proje: `${mr.projects?.job_no} ${mr.projects?.name}`, Başlık: mr.title, WPS: mr.wps_code, ROS: mr.ros_date, Durum: mr.status, 'Bütçe kalemi': mr.budget_item }),
      ['#', 'Tanım', 'Miktar', 'Birim', 'Maliyet kodu', 'WPS', 'ROS'], (ls ?? []).map((l) => [nf(l.item_no), l.description, Number(l.qty), l.unit, l.cost_code, l.wps_code, l.ros_date]));
  } else if (params.type === 'ambar') {
    const { data: d } = await s.from('stock_docs').select('*, w:warehouses!stock_docs_warehouse_id_fkey(code, name), tw:warehouses!stock_docs_to_warehouse_id_fkey(code), projects(job_no), vendors(name)').eq('id', params.id).single();
    const { data: mv } = await s.from('stock_moves').select('qty, serial_no, inventory_items(inv_no, description, unit), locations(code)').eq('doc_id', params.id);
    const shown = (mv ?? []).filter((m) => d.doc_type !== 'transfer' || Number(m.qty) < 0);
    html = page(`Ambar belgesi ${d.number}`, grid({ Tür: d.doc_type, Tarih: d.doc_date, Ambar: `${d.w?.code}${d.tw ? ' → ' + d.tw.code : ''}`, Proje: d.projects?.job_no, Tedarikçi: d.vendors?.name, Fatura: d.invoice_no, İrsaliye: d.delivery_note_no, 'İş emri': d.work_order }),
      ['Env.', 'Tanım', 'Lokasyon', 'Seri', 'Miktar', 'Birim'], shown.map((m: any) => [m.inventory_items?.inv_no, m.inventory_items?.description, m.locations?.code, m.serial_no, Math.abs(Number(m.qty)), m.inventory_items?.unit]));
  } else return new NextResponse('Bilinmeyen belge', { status: 404 });
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
