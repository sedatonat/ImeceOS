import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { KIND, RESULT, itemFails, limits, type Answer, type CItem } from '@/lib/qaqc';

const e = (v: any) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const d = (v?: string | null) => (v ? new Date(v).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' }) : '—');

/** Muayene talebi / ITR çıktısı: kontrol listesi, sonuç kutuları (A/B/C) ve üç taraf imza alanı. Islak imza gereken şantiyeler için. */
export async function GET(_: NextRequest, { params }: { params: { number: string } }) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse('Oturum yok', { status: 401 });
  const { data: i } = await s.from('qc_inspections').select('*, projects(job_no, name), vendors:vendor_id(name), site_locations:location_id(code, name)').eq('number', params.number).maybeSingle<any>();
  if (!i) return new NextResponse('Bulunamadı', { status: 404 });
  const [{ data: cl }, { data: act }] = await Promise.all([
    i.checklist_id ? s.from('qc_checklists').select('code, name, items, version').eq('id', i.checklist_id).single() : Promise.resolve({ data: null as any }),
    i.activity_id ? s.from('qc_itp_activities').select('seq, activity, reference, criteria, qc_itps(number, rev)').eq('id', i.activity_id).single() : Promise.resolve({ data: null as any }),
  ]);
  const { data: wet } = await s.rpc('qc_wet_needed', { pj: i.project_id, k: i.kind, own: i.wet_sign_required });
  const { data: sg } = await s.from('qc_signoffs').select('party, decision, comment, signed_at, sig_hash, profiles:user_id(first_name, last_name, email)').eq('inspection_id', i.id).order('signed_at');
  const items: CItem[] = cl?.items ?? [], ans: Answer[] = i.answers ?? [];
  const PN: Record<string, string> = { QC: 'Kalite (QC)', CONSULTANT: 'Müşavir', CLIENT: 'İşveren', THIRD: '3. taraf', CONTRACTOR: 'Yüklenici' };
  const sigRows = (sg ?? []).map((x: any) => `<tr><td>${e(PN[x.party] ?? x.party)}</td><td>${e([x.profiles?.first_name, x.profiles?.last_name].filter(Boolean).join(' ') || x.profiles?.email)}</td><td><b>${e(x.decision === 'NOSHOW' ? 'Gelmedi' : x.decision)}</b></td><td>${d(x.signed_at)}</td><td>${e(x.comment ?? '')}</td><td style="font:9px monospace">${e(x.sig_hash)}</td></tr>`).join('');
  const rows = items.map((it, k) => { const a = ans.find((x) => x.i === k), f = itemFails(it, a); return `<tr><td>${k + 1}</td><td>${e(it.t)}${it.crit ? ' <b>(kritik)</b>' : ''}</td><td>${e(it.k === 'number' ? limits(it) : '')}</td><td>${a ? e(a.v === 'ok' ? 'Uygun' : a.v === 'nok' ? 'Uygun değil' : a.v === 'na' ? '—' : a.v) : ''}</td><td>${f === true ? '✗' : f === false ? '✓' : ''}</td><td>${e(a?.note ?? '')}</td></tr>`; }).join('');
  const box = (k: string) => `<span class="b">${i.result === k ? '■' : '□'}</span> ${e(RESULT[k].l)}`;
  const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${e(i.number)}</title>
<style>body{font:12px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#111;margin:28px}h1{font-size:18px;margin:4px 0}.k{color:#666;font-size:10px;text-transform:uppercase;letter-spacing:.14em}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 16px;margin:14px 0;border:1px solid #ccc;padding:10px}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #bbb;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f1f1f1;font-size:10px;text-transform:uppercase}
.r{margin:14px 0;display:flex;gap:24px;font-size:13px}.b{font-size:15px}.s{margin-top:36px;display:grid;grid-template-columns:repeat(3,1fr);gap:24px}.s div{border-top:1px solid #333;padding-top:4px;font-size:11px;min-height:48px}@media print{button{display:none}}</style></head><body>
<button onclick="print()" style="float:right">Yazdır</button><p class="k">${e(i.projects?.job_no)} · ${e(i.projects?.name)} · ImeceOS QA/QC</p>
<h1>${e(KIND[i.kind]?.l ?? i.kind).toLocaleUpperCase('tr')} TALEBİ · ${e(i.number)}${i.attempt > 1 ? ` (${i.attempt}. muayene)` : ''}</h1>
<div class="g"><div><div class="k">İş / faaliyet</div><b>${e(i.title)}</b></div><div><div class="k">Lokasyon</div>${e(i.site_locations ? `${i.site_locations.code} · ${i.site_locations.name}` : i.location_text)}</div><div><div class="k">Planlanan</div>${d(i.planned_at)}</div>
<div><div class="k">Firma</div>${e(i.vendors?.name)}</div><div><div class="k">WPS</div>${e(i.wps_code)}</div><div><div class="k">ITP</div>${act ? `${e(act.qc_itps?.number)} rev ${e(act.qc_itps?.rev)} · adım ${Number(act.seq)}` : '—'}</div>
${act ? `<div style="grid-column:span 3"><div class="k">Kabul kriteri · referans</div>${e(act.criteria)} · ${e(act.reference)}</div>` : ''}${i.description ? `<div style="grid-column:span 3"><div class="k">Açıklama</div>${e(i.description)}</div>` : ''}</div>
${items.length ? `<p class="k">Kontrol listesi · ${e(cl.code)} v${e(cl.version)} · ${e(cl.name)}</p><table><thead><tr><th>#</th><th>Madde</th><th>Kriter</th><th>Bulgu</th><th></th><th>Not</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
<div class="r"><span class="k" style="align-self:center">Sonuç</span>${box('A')}${box('B')}${box('C')}</div>${i.result_note ? `<p>${e(i.result_note)}</p>` : ''}
${wet ? '<p style="margin-top:12px;border:1px solid #000;padding:6px 8px"><b>Islak imza zorunlu.</b> Bu form taraflarca imzalanıp taranarak sisteme yüklenmeden kayıt kapanmaz.</p>' : ''}<p class="k" style="margin-top:18px">Dijital imzalar</p>${sigRows ? `<table><thead><tr><th>Taraf</th><th>İmzalayan</th><th>Karar</th><th>Zaman</th><th>Yorum</th><th>İmza özeti (sha256)</th></tr></thead><tbody>${sigRows}</tbody></table>` : '<p>Henüz imza yok.</p>'}
<p style="font-size:10px;color:#666">İmzalar ImeceOS'ta kullanıcı hesabıyla atılmıştır; özet, kullanıcı + zaman + karar + kontrol listesi cevaplarından üretilir ve kaydın değişmediğini doğrular.</p>
</body></html>`;
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
