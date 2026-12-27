import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { KIND, RESULT, itemFails, limits, type Answer, type CItem } from '@/lib/qaqc';
import { fmtDateTimeS } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { tx, uiLang, uiLocale } from '@/lib/tx';

const e = (v: any) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** Inspection request / ITR printout: checklist, result boxes (A/B/C) and three-party signature fields. For sites that require wet signatures. */
export async function GET(_: NextRequest, props: { params: Promise<{ number: string }> }) {
  const params = await props.params;
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const { data: i } = await s.from('qc_inspections').select('*, projects(job_no, name), vendors:vendor_id(name), site_locations:location_id(code, name)').eq('number', params.number).maybeSingle<any>();
  if (!i) return new NextResponse(tx('Not found'), { status: 404 });
  const [{ data: cl }, { data: act }] = await Promise.all([
    i.checklist_id ? s.from('qc_checklists').select('code, name, items, version').eq('id', i.checklist_id).single() : Promise.resolve({ data: null as any }),
    i.activity_id ? s.from('qc_itp_activities').select('seq, activity, reference, criteria, qc_itps(number, rev)').eq('id', i.activity_id).single() : Promise.resolve({ data: null as any }),
  ]);
  const { data: wet } = await s.rpc('qc_wet_needed', { pj: i.project_id, k: i.kind, own: i.wet_sign_required });
  const { data: sg } = await s.from('qc_signoffs').select('party, decision, comment, signed_at, sig_hash, profiles:user_id(first_name, last_name, email)').eq('inspection_id', i.id).order('signed_at');
  const items: CItem[] = cl?.items ?? [], ans: Answer[] = i.answers ?? [];
  const PN: Record<string, string> = { QC: tx('Quality (QC)'), CONSULTANT: tx('Consultant'), CLIENT: tx('Client'), THIRD: tx('3rd party'), CONTRACTOR: tx('Contractor') };
  const sigRows = (sg ?? []).map((x: any) => `<tr><td>${e(PN[x.party] ?? x.party)}</td><td>${e([x.profiles?.first_name, x.profiles?.last_name].filter(Boolean).join(' ') || x.profiles?.email)}</td><td><b>${e(x.decision === 'NOSHOW' ? tx('Did not attend') : x.decision)}</b></td><td>${fmtDateTimeS(x.signed_at)}</td><td>${e(x.comment ?? '')}</td><td style="font:9px monospace">${e(x.sig_hash)}</td></tr>`).join('');
  const rows = items.map((it, k) => { const a = ans.find((x) => x.i === k), f = itemFails(it, a); return `<tr><td>${k + 1}</td><td>${e(it.t)}${it.crit ? ` <b>(${tx('critical')})</b>` : ''}</td><td>${e(it.k === 'number' ? limits(it) : '')}</td><td>${a ? e(a.v === 'ok' ? tx('Acceptable') : a.v === 'nok' ? tx('Not acceptable') : a.v === 'na' ? '—' : it.k === 'number' ? numberInput(a.v) : a.v) : ''}</td><td>${f === true ? '✗' : f === false ? '✓' : ''}</td><td>${e(a?.note ?? '')}</td></tr>`; }).join('');
  const box = (k: string) => `<span class="b">${i.result === k ? '■' : '□'}</span> ${e(RESULT[k].l)}`;
  const html = `<!DOCTYPE html><html lang="${uiLang()}"><head><meta charset="utf-8"><title>${e(i.number)}</title>
<style>body{font:12px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#111;margin:28px}h1{font-size:18px;margin:4px 0}.k{color:#666;font-size:10px;text-transform:uppercase;letter-spacing:.14em}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 16px;margin:14px 0;border:1px solid #ccc;padding:10px}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #bbb;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f1f1f1;font-size:10px;text-transform:uppercase}
.r{margin:14px 0;display:flex;gap:24px;font-size:13px}.b{font-size:15px}.s{margin-top:36px;display:grid;grid-template-columns:repeat(3,1fr);gap:24px}.s div{border-top:1px solid #333;padding-top:4px;font-size:11px;min-height:48px}@media print{button{display:none}}</style></head><body>
<button onclick="print()" style="float:right">${tx('Print')}</button><p class="k">${e(i.projects?.job_no)} · ${e(i.projects?.name)} · ImeceOS QA/QC</p>
<h1>${e(KIND[i.kind]?.l ?? i.kind).toLocaleUpperCase(uiLocale())} ${tx('REQUEST')} · ${e(i.number)}${i.attempt > 1 ? ` (${tx('inspection {n}', { n: i.attempt })})` : ''}</h1>
<div class="g"><div><div class="k">${tx('Work / activity')}</div><b>${e(i.title)}</b></div><div><div class="k">${tx('Location')}</div>${e(i.site_locations ? `${i.site_locations.code} · ${i.site_locations.name}` : i.location_text)}</div><div><div class="k">${tx('Planned')}</div>${fmtDateTimeS(i.planned_at)}</div>
<div><div class="k">${tx('Company')}</div>${e(i.vendors?.name)}</div><div><div class="k">WPS</div>${e(i.wps_code)}</div><div><div class="k">ITP</div>${act ? `${e(act.qc_itps?.number)} rev ${e(act.qc_itps?.rev)} · ${tx('step {n}', { n: Number(act.seq) })}` : '—'}</div>
${act ? `<div style="grid-column:span 3"><div class="k">${tx('Acceptance criterion · reference')}</div>${e(act.criteria)} · ${e(act.reference)}</div>` : ''}${i.description ? `<div style="grid-column:span 3"><div class="k">${tx('Description')}</div>${e(i.description)}</div>` : ''}</div>
${items.length ? `<p class="k">${tx('Checklist')} · ${e(cl.code)} v${e(cl.version)} · ${e(cl.name)}</p><table><thead><tr><th>#</th><th>${tx('Clause')}</th><th>${tx('Criterion')}</th><th>${tx('Finding')}</th><th></th><th>${tx('Note')}</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
<div class="r"><span class="k" style="align-self:center">${tx('Result')}</span>${box('A')}${box('B')}${box('C')}</div>${i.result_note ? `<p>${e(i.result_note)}</p>` : ''}
${wet ? tx('<p style="margin-top:12px;border:1px solid #000;padding:6px 8px"><b>Wet signature required.</b> The record cannot be closed until this form is signed by the parties, scanned and uploaded.</p>') : ''}<p class="k" style="margin-top:18px">${tx('Digital signatures')}</p>${sigRows ? `<table><thead><tr><th>${tx('Party')}</th><th>${tx('Signed by')}</th><th>${tx('Decision')}</th><th>${tx('Date & time')}</th><th>${tx('Comment')}</th><th>${tx('Signature digest (sha256)')}</th></tr></thead><tbody>${sigRows}</tbody></table>` : tx('<p>No signatures yet.</p>')}
<p style="font-size:10px;color:#666">${tx('Signatures were made in ImeceOS with the user account; the digest is produced from user + time + decision + checklist answers and verifies that the record has not changed.')}</p>
</body></html>`;
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
