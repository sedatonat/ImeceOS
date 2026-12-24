import QRCode from 'qrcode';
import { createClient } from '@/lib/supabase/server';
import { fmtDay } from '@/lib/format';
import { tx, uiLang } from '@/lib/tx';

/** QR labels: PO no + item no + inventory no (stuck on the material; scanned at counting and issue). */
export async function GET(req: Request, { params }: { params: { type: string; id: string } }) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new Response(tx('No session'), { status: 401 });
  if (params.type === 'lokasyon' || params.type === 'lokasyonlar' || params.type === 'secili') {
    // Location QR: short address /q/<code>. Opens in the app if installed, otherwise on the web.
    // lokasyon: single location (id) · lokasyonlar: all of a project (id = project) · secili: ?ids=a,b,c (id = project)
    const u = new URL(req.url);
    const size = ['50', '70', 'a4'].includes(u.searchParams.get('s') ?? '') ? u.searchParams.get('s')! : '70';
    const q = s.from('site_locations').select('id, code, name, kind, qr_token, projects(job_no, name)').order('code');
    const ids = u.searchParams.getAll('ids').flatMap((x) => x.split(',')).filter((x) => /^[0-9a-f-]{36}$/.test(x));
    const { data: locs } = params.type === 'lokasyon' ? await q.eq('id', params.id) : params.type === 'secili' ? await q.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']) : await q.eq('project_id', params.id);
    if (!locs?.length) return new Response(tx('No location'), { status: 404 });
    await s.from('site_locations').update({ qr_printed_at: new Date().toISOString() }).in('id', locs.map((l: any) => l.id));
    const origin = process.env.NEXT_PUBLIC_SITE_URL || u.origin;
    const esc = (x: any) => String(x ?? '').replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'));
    const qrW = size === '50' ? 150 : 170;
    const cards = await Promise.all(locs.map(async (l: any) => `<div class="c">${await QRCode.toString(`${origin}/q/${l.qr_token}`, { type: 'svg', margin: 0, width: qrW, errorCorrectionLevel: 'M' })}<div class="t"><small>${esc(l.projects?.job_no)} · ${tx('SITE LOCATION')}</small><b>${esc(l.code)}</b><span>${esc(l.name)}</span><small>${tx('Scan with your phone camera for an NCR')}</small></div></div>`));
    const css = size === '50'
      ? '.g{display:grid;grid-template-columns:repeat(auto-fill,50mm);gap:4mm}.c{width:50mm;height:50mm;flex-direction:column;justify-content:center;padding:3mm}.c svg{width:30mm;height:30mm}.t{text-align:center}b{font-size:12pt}span{font-size:7pt}small{font-size:5.5pt}'
      : size === 'a4'
      ? '.g{display:grid;grid-template-columns:repeat(2,1fr);gap:6mm}.c{height:62mm;padding:5mm}.c svg{width:42mm;height:42mm}b{font-size:20pt}span{font-size:11pt}small{font-size:7pt}'
      : '.g{display:grid;grid-template-columns:repeat(auto-fill,100mm);gap:4mm}.c{width:100mm;height:70mm;padding:5mm}.c svg{width:48mm;height:48mm}b{font-size:22pt}span{font-size:11pt}small{font-size:7pt}';
    const html = `<!DOCTYPE html><html lang="${uiLang()}"><head><meta charset="utf-8"><title>${tx('Location QR labels')}</title><style>@page{margin:8mm}body{font-family:Arial,sans-serif;margin:0}.c{display:flex;gap:4mm;align-items:center;border:0.6mm solid #000;border-radius:3mm;box-sizing:border-box;break-inside:avoid}.c svg{flex:none}b{display:block}span{display:block;margin:1mm 0 2mm}small{display:block;color:#444}.bar{padding:8px;font:13px Arial}@media print{.bar{display:none}}${css}</style></head><body><div class="bar"><button onclick="print()">${tx('Print')}</button> ${tx('{n} labels · size:', { n: locs.length })} <a href="?s=50${ids.length ? '&ids=' + ids.join(',') : ''}">50×50 mm</a> · <a href="?s=70${ids.length ? '&ids=' + ids.join(',') : ''}">70×100 mm</a> · <a href="?s=a4${ids.length ? '&ids=' + ids.join(',') : ''}">${tx('A4 8-up')}</a></div><div class="g">${cards.join('')}</div></body></html>`;
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  if (params.type === 'baski') {
    // Label of a paper copy: scanning it says whether the copy is still valid. ?ids=a,b,c
    const u = new URL(req.url), ids = u.searchParams.getAll('ids').flatMap((x) => x.split(',')).filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 200);
    const { data: ps } = await s.from('v_dc_prints').select('id, token, number, title, rev, copies, holder, place, location_name, handed_on').in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).order('number');
    if (!ps?.length) return new Response(tx('No document'), { status: 404 });
    const origin = process.env.NEXT_PUBLIC_SITE_URL || u.origin, esc = (x: any) => String(x ?? '').replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'));
    const cards = (await Promise.all(ps.map(async (p: any) => { const qr = await QRCode.toString(`${origin}/q/${p.token}`, { type: 'svg', margin: 0, width: 150, errorCorrectionLevel: 'M' });
      return Array.from({ length: Math.min(p.copies, 50) }, (_, i) => `<div class="c">${qr}<div class="t"><b>${esc(p.number)}</b><strong>${tx('Rev {r}', { r: esc(p.rev) })}</strong><span>${esc(p.title)}</span><small>${esc([p.location_name, p.place, p.holder].filter(Boolean).join(' · '))}</small><small>${esc(fmtDay(p.handed_on))}${p.copies > 1 ? ` · ${i + 1}/${p.copies}` : ''}</small><em>${tx('Scan it before you build: is this copy still valid?')}</em></div></div>`).join(''); }))).join('');
    const html = `<!DOCTYPE html><html lang="${uiLang()}"><head><meta charset="utf-8"><title>${tx('Labels of the prints')}</title><style>@page{margin:8mm}body{font-family:Arial,sans-serif;margin:0}.g{display:grid;grid-template-columns:repeat(2,1fr);gap:4mm}.c{display:flex;gap:4mm;align-items:center;border:0.5mm solid #000;border-radius:2mm;padding:4mm;break-inside:avoid}.c svg{width:34mm;height:34mm;flex:none}.t{display:grid;gap:1mm;min-width:0}b{font-size:10pt}strong{font-size:16pt}span{font-size:9pt}small{font-size:7.5pt}em{font-size:7pt}</style></head><body onload="print()"><div class="g">${cards}</div></body></html>`;
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  if (params.type === 'palet') {
    const { data: d } = await s.from('stock_docs').select('number, doc_date, pallets, notes, transferred_by, w:warehouses!stock_docs_warehouse_id_fkey(code, name), tw:warehouses!stock_docs_to_warehouse_id_fkey(code, name), projects(job_no, name)').eq('id', params.id).maybeSingle();
    if (!d) return new Response(tx('No document'), { status: 404 });
    const { data: mv } = await s.from('stock_moves').select('qty, inventory_items(inv_no, description, unit, po(number), po_lines(item_no), projects(job_no))').eq('doc_id', params.id).lt('qty', 0);
    const esc = (x: any) => String(x ?? '').replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'));
    const n = Math.max(Number((d as any).pallets ?? 1), 1);
    const proj = (d as any).projects?.job_no ?? (mv ?? []).map((m: any) => m.inventory_items?.projects?.job_no).find(Boolean) ?? '—';
    const rows = (mv ?? []).map((m: any) => `<tr><td>${esc(m.inventory_items?.po?.number ?? '—')}</td><td>${esc(m.inventory_items?.po_lines?.item_no ?? '—')}</td><td>${esc(m.inventory_items?.description)}</td><td class="r">${Math.abs(Number(m.qty))} ${esc(m.inventory_items?.unit)}</td></tr>`).join('');
    const qr = await QRCode.toString(`SOPS|TR:${(d as any).number}`, { type: 'svg', margin: 0, width: 120 });
    const label = (i: number) => `<section class="p"><header><div><small>${tx('SENDING SITE / PROJECT')}</small><b>${esc(proj)}</b><small>${esc((d as any).w?.code)} · ${esc((d as any).w?.name)}</small></div><div><small>${tx('RECEIVING STORE')}</small><b>${esc((d as any).tw?.code)}</b><small>${esc((d as any).tw?.name)}</small></div><div class="q">${qr}</div></header>
      <p class="m"><b>${esc((d as any).number)}</b> · ${esc((d as any).doc_date)} · ${tx('Pallet')} <b>${i}/${n}</b>${(d as any).transferred_by ? tx(' · prepared by ') + esc((d as any).transferred_by) : ''}</p>
      <table><thead><tr><th>${tx('PO no.')}</th><th>${tx('PO item')}</th><th>${tx('Material description')}</th><th class="r">${tx('Qty')}</th></tr></thead><tbody>${rows}</tbody></table>${(d as any).notes ? `<p class="m">${esc((d as any).notes)}</p>` : ''}</section>`;
    const html = `<!DOCTYPE html><html lang="${uiLang()}"><head><meta charset="utf-8"><title>${tx('Pallet labels')} ${esc((d as any).number)}</title><style>body{font:12px Arial;margin:10px}.p{border:2px solid #000;padding:10px;margin-bottom:12px;break-after:page}header{display:flex;gap:16px;align-items:flex-start;border-bottom:1px solid #000;padding-bottom:6px}header div{flex:1}header b{display:block;font-size:22px}small{display:block;font-size:10px;color:#444}.q{flex:none!important}.q svg{width:110px;height:110px}.m{margin:6px 0}table{width:100%;border-collapse:collapse}th,td{border:1px solid #888;padding:3px 5px;text-align:left}.r{text-align:right}@media print{button{display:none}}</style></head><body><button onclick="print()">${tx('Print')}</button>${Array.from({ length: n }, (_, i) => label(i + 1)).join('')}</body></html>`;
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  let items: { inv: number; desc: string; po: string; line: string; qty: string; loc: string }[] = [];
  if (params.type === 'ambar') {
    const { data } = await s.from('stock_moves').select('qty, inventory_items(inv_no, description, unit, po(number), po_lines(item_no)), locations(code)').eq('doc_id', params.id).gt('qty', 0);
    items = (data ?? []).map((m: any) => ({ inv: m.inventory_items?.inv_no, desc: m.inventory_items?.description, po: m.inventory_items?.po?.number ?? '—', line: m.inventory_items?.po_lines?.item_no ?? '—', qty: `${m.qty} ${m.inventory_items?.unit}`, loc: m.locations?.code ?? '' }));
  } else {
    const { data } = await s.from('inventory_items_r').select('inv_no, description, qty, unit, po(number), po_lines(item_no)').eq('po_id', params.id);
    items = (data ?? []).map((m: any) => ({ inv: m.inv_no, desc: m.description, po: m.po?.number ?? '—', line: m.po_lines?.item_no ?? '—', qty: `${m.qty} ${m.unit}`, loc: '' }));
  }
  const cards = await Promise.all(items.map(async (i) => `<div class="c">${await QRCode.toString(`SOPS|INV:${i.inv}|PO:${i.po}|L:${i.line}`, { type: 'svg', margin: 0, width: 110 })}<div><b>${tx('INV')} ${i.inv}</b><br>${i.po} · #${i.line}<br><small>${String(i.desc ?? '').replace(/</g, '&lt;')}</small><br>${i.qty} ${i.loc}</div></div>`));
  const html = `<!DOCTYPE html><html lang="${uiLang()}"><head><meta charset="utf-8"><title>${tx('QR labels')}</title><style>body{font:11px Arial;margin:12px}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.c{display:flex;gap:8px;border:1px dashed #999;padding:8px;break-inside:avoid}.c svg{width:90px;height:90px;flex:none}@media print{button{display:none}}</style></head><body><button onclick="print()">${tx('Print')}</button><div class="g">${cards.join('')}</div></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
