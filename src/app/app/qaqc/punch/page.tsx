import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill, Props, SidePanel, StatusTabs } from '@/components/ui';
import { DISC, PUNCH_CAT, PUNCH_NEXT, PUNCH_OPEN, PUNCH_STATUS, QC, ballInCourt, discLabel, today } from '@/lib/qaqc';
import { Cat, Chips, Empty, F, Flash, Head, LocSelect, NotInstalled, PersonSelect, VendorSelect, lookups } from '../ui';
import { createPunch, deductPunch, movePunch, ncrFromPunch } from '../actions';

export const dynamic = 'force-dynamic';

/** Punch / snag listesi. Procore Punch List akışı: açan → firma (iş bekleniyor) → kontrole hazır → onaylayıcı (kapat / kabul etme), itiraz. Kategori A/B/C teslim sertifikasını bloklar. */
export default async function Punch({ searchParams: sp }: { searchParams: { s?: string; c?: string; v?: string; loc?: string; mine?: string; id?: string; new?: string; ok?: string; err?: string } }) {
  const { supabase, user } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [{ data }, { data: rc }] = await Promise.all([
    supabase.from('qc_punch').select('*').order('created_at', { ascending: false }).limit(2000),
    supabase.from('qc_root_causes').select('code, category, name').eq('is_active', true).order('sort'),
  ]);
  const all = data ?? [], t = today();
  const mineF = (p: any) => (['OPEN', 'NOT_ACCEPTED'].includes(p.status) && p.assignee_id === user.id) || (p.status === 'READY' && [p.approver_id, p.manager_id].includes(user.id)) || (p.status === 'DISPUTED' && p.manager_id === user.id) || (p.status === 'DRAFT' && p.created_by === user.id);
  const tab = sp.s ?? 'open';
  const tf: Record<string, (p: any) => boolean> = { open: (p) => PUNCH_OPEN.includes(p.status), OPEN: (p) => ['OPEN', 'NOT_ACCEPTED'].includes(p.status), READY: (p) => p.status === 'READY', DISPUTED: (p) => p.status === 'DISPUTED', late: (p) => PUNCH_OPEN.includes(p.status) && p.due_date && p.due_date < t, CLOSED: (p) => p.status === 'CLOSED', all: () => true };
  let rows = all.filter(tf[tab] ?? tf.open);
  if (sp.mine) rows = rows.filter(mineF);
  if (sp.c) rows = rows.filter((p: any) => p.category === sp.c);
  if (sp.v) rows = rows.filter((p: any) => p.vendor_id === sp.v);
  if (sp.loc) rows = rows.filter((p: any) => p.location_id === sp.loc || L.loc[p.location_id]?.parent_id === sp.loc);
  const keep = (o: Record<string, string | undefined>) => `${QC}/punch?${new URLSearchParams(Object.entries({ s: tab, c: sp.c, v: sp.v, loc: sp.loc, mine: sp.mine, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const cur = all.find((p: any) => p.number === sp.id);
  const [{ data: pos }, { data: hks }] = cur?.backcharge || cur?.deduct ? await Promise.all([
    supabase.from('po').select('id, number, title, vendor_id').eq('project_id', cur.project_id).order('number'),
    supabase.from('hakedis').select('id, po_id, period_no, status, other_deductions').in('status', ['draft', 'waiting']).order('period_no'),
  ]) : [{ data: [] as any[] }, { data: [] as any[] }];
  const myPos = (pos ?? []).filter((o: any) => !cur?.vendor_id || o.vendor_id === cur.vendor_id);
  const openAll = all.filter((p: any) => PUNCH_OPEN.includes(p.status));
  // firma × kategori özeti
  const byVendor = Object.entries(openAll.reduce((m: Record<string, any>, p: any) => { const k = p.vendor_id ?? ''; m[k] ??= { A: 0, B: 0, C: 0, late: 0 }; m[k][p.category]++; if (p.due_date && p.due_date < t) m[k].late++; return m; }, {})).sort((a: any, b: any) => b[1].A - a[1].A || b[1].B - a[1].B);

  return (
    <div className="min-w-0">
      <Head kicker="punch · snag" title="Punch listesi"
        sub="Teslim öncesi eksik / kusur listesi. A: mekanik tamamlama ya da teslim öncesi kapanmalı · B: devreye alma / geçici kabul öncesi · C: kozmetik, teslimden sonra da kapanabilir. Top kimdeyse (firma, onaylayıcı, punch yöneticisi) listede onun adına görünür. Muayenede uygun olmayan maddeler buraya kendiliğinden düşer.">
        <Link href={keep({ mine: sp.mine ? undefined : '1' })} className="btn-ghost">{sp.mine ? 'Tüm kayıtlar' : 'Top bende'}</Link>
        <Link href={keep({ new: '1' })} className="btn-gold">Punch aç</Link>
      </Head>
      <Flash sp={sp} />
      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-3">
          {(['A', 'B', 'C'] as const).map((c) => { const n = openAll.filter((p: any) => p.category === c).length; return (
            <Link key={c} href={keep({ c: sp.c === c ? undefined : c })} className={`card flex items-center gap-3 p-4 transition hover:border-layer/60 ${sp.c === c ? 'border-gold/60' : ''}`}>
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl border text-[18px] font-bold ${PUNCH_CAT[c].c}`}>{c}</span>
              <span className="min-w-0 flex-1"><span className="block text-[22px] font-semibold tabular-nums">{n}</span><span className="block truncate text-[11px] text-muted">{PUNCH_CAT[c].desc}</span></span></Link>); })}
        </div>
        <StatusTabs tabs={[['open', 'Açık'], ['OPEN', 'İş bekleniyor'], ['READY', 'Kontrol bekliyor'], ['DISPUTED', 'İtiraz'], ['late', 'Gecikmiş'], ['CLOSED', 'Kapalı'], ['all', 'Tümü']].map(([k, l]) => ({ k, l, n: all.filter(tf[k]).length, tone: k === 'late' || k === 'DISPUTED' ? 'danger' as const : undefined }))} cur={tab} href={(k) => keep({ s: k })} />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div>
            <form className="mb-3 flex flex-wrap gap-2"><input type="hidden" name="s" value={tab} />
              <select name="v" defaultValue={sp.v ?? ''} className="input !w-auto"><option value="">Tüm firmalar</option>{L.vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
              <div className="w-64"><LocSelect locations={L.locations} projects={L.projects} name="loc" value={sp.loc} /></div><button className="btn-ghost">Süz</button></form>
            {rows.length ? (
              <div className="card overflow-x-auto">
                <table className="tbl min-w-[860px]"><thead><tr><th className="w-10">Kat.</th><th>No</th><th>Başlık</th><th>Lokasyon</th><th>Firma</th><th>Top kimde</th><th>Termin</th><th>Durum</th></tr></thead>
                  <tbody>{rows.map((p: any) => (
                    <tr key={p.id}>
                      <td><Cat c={p.category} /></td>
                      <td><Link href={keep({ id: p.number })} scroll={false} className="code hover:text-gold">{p.number}</Link></td>
                      <td className="max-w-[300px]"><Link href={keep({ id: p.number })} scroll={false} className="hover:text-gold">{p.title}</Link><span className="block text-[11px] text-muted">{discLabel(p.discipline)}{p.backcharge ? ' · back-charge' : ''}{p.ncr_id ? ' · NCR' : ''}</span></td>
                      <td className="text-[12px]">{L.loc[p.location_id]?.code ?? p.location_text ?? '—'}</td>
                      <td className="max-w-[150px] truncate text-[12px]">{L.vn[p.vendor_id] ?? '—'}</td>
                      <td className="text-[12px]">{ballInCourt(p)}</td>
                      <td className={`text-[12px] tabular-nums ${PUNCH_OPEN.includes(p.status) && p.due_date && p.due_date < t ? 'text-danger' : ''}`}>{p.due_date ?? '—'}</td>
                      <td><Pill tone={PUNCH_STATUS[p.status]?.tone}>{PUNCH_STATUS[p.status]?.l}</Pill></td>
                    </tr>))}</tbody></table>
              </div>) : <Empty t="Bu süzgeçte punch yok" />}
          </div>
          <aside className="card self-start p-4">
            <p className="font-semibold">Firmaya göre açık punch</p>
            <table className="tbl mt-2"><thead><tr><th>Firma</th><th className="num text-danger">A</th><th className="num text-warn">B</th><th className="num">C</th><th className="num">Gecikmiş</th></tr></thead>
              <tbody>{byVendor.map(([v, n]: any) => <tr key={v}><td className="max-w-[120px] truncate text-[12px]"><Link href={keep({ v: v || undefined })} className="hover:text-gold">{L.vn[v] ?? 'Atanmamış'}</Link></td><td className="num">{n.A}</td><td className="num">{n.B}</td><td className="num">{n.C}</td><td className={`num ${n.late ? 'text-danger' : ''}`}>{n.late}</td></tr>)}</tbody></table>
          </aside>
        </div>
      </div>

      {sp.new && (
        <SidePanel title="Punch aç" sub="Mahalde QR okutup açmak daha hızlıdır; lokasyon ve alt sistem kendiliğinden gelir." close={keep({ new: undefined })}>
          <form action={createPunch} className="space-y-3">
            <input type="hidden" name="back" value={keep({ new: undefined })} />
            <F l="Başlık"><input name="title" required className="input" placeholder="Kapı kasası şakülde değil" /></F>
            <F l="Ayrıntı"><textarea name="description" rows={3} className="input" /></F>
            <div className="grid grid-cols-3 gap-2">{(['A', 'B', 'C'] as const).map((c) => (
              <label key={c} className="cursor-pointer"><input type="radio" name="category" value={c} defaultChecked={c === 'B'} className="peer sr-only" />
                <span className={`block rounded-xl border p-2 text-center text-[12px] peer-checked:bg-surface-2 peer-checked:ring-1 peer-checked:ring-gold ${PUNCH_CAT[c].c}`}><b className="text-[16px]">{c}</b><span className="block text-[10px] text-muted">{PUNCH_CAT[c].desc.split(' (')[0].split(';')[0]}</span></span></label>))}</div>
            <F l="Lokasyon"><LocSelect locations={L.locations} projects={L.projects} value={sp.loc} /></F>
            <div className="grid grid-cols-2 gap-2">
              <F l="Proje (lokasyonsuz)"><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
              <F l="Disiplin"><select name="discipline" className="input"><option value="">—</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
              <F l="Düzeltecek firma"><VendorSelect vendors={L.vendors} /></F>
              <F l="Düzeltecek kişi"><PersonSelect people={L.people} name="assignee_id" /></F>
              <F l="Onaylayıcı (kapatır)"><PersonSelect people={L.people} name="approver_id" value={user.id} /></F>
              <F l="Termin"><DateField name="due_date" className="input" /></F>
              <F l="Kök neden"><select name="root_cause" className="input"><option value="">—</option>{(rc ?? []).map((r: any) => <option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></F>
              <F l="Tahmini maliyet"><input name="cost_est" inputMode="decimal" className="input" /></F>
            </div>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="backcharge" className="h-4 w-4" /> Firmaya yansıt (back-charge)</label>
            <p className="text-[11px] text-muted">Termin boşsa kategoriye göre ayardaki gün sayısı uygulanır.</p>
            <div className="flex gap-2"><button name="go" value="draft" className="btn-ghost">Taslak</button><button name="go" value="open" className="btn-gold flex-1">Firmaya gönder</button></div>
          </form>
        </SidePanel>)}

      {cur && (
        <SidePanel title={<span className="flex items-center gap-2"><Cat c={cur.category} /><span className="code">{cur.number}</span> {cur.title}</span>} sub={`Top: ${ballInCourt(cur)} · ${PUNCH_STATUS[cur.status]?.l}`} close={keep({ id: undefined })}>
          <div className="space-y-4">
            {cur.description && <p className="whitespace-pre-wrap text-[14px]">{cur.description}</p>}
            {cur.response && <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-[13px]"><span className="label">Firma yanıtı</span>{cur.response}</p>}
            <div className="flex flex-wrap gap-2">{(PUNCH_NEXT[cur.status] ?? []).map(([to, l, c]) => (
              <form key={to} action={movePunch.bind(null, cur.number)} className="contents"><input type="hidden" name="to" value={to} /><input type="hidden" name="back" value={keep({ id: cur.number })} /><button className={c}>{l}</button></form>))}</div>
            {['OPEN', 'NOT_ACCEPTED', 'READY', 'DISPUTED'].includes(cur.status) && (
              <form action={movePunch.bind(null, cur.number)} className="space-y-2"><input type="hidden" name="back" value={keep({ id: cur.number })} />
                <F l="Not / yanıt"><textarea name="response" rows={2} className="input" placeholder="Ne yapıldı, neden itiraz edildi…" /></F>
                <div className="grid grid-cols-2 gap-2">
                  <F l="Kategori"><select name="category" defaultValue={cur.category} className="input">{['A', 'B', 'C'].map((c) => <option key={c}>{c}</option>)}</select></F>
                  <F l="Termin"><DateField name="due_date" defaultValue={cur.due_date ?? ''} className="input" /></F>
                  <F l="Firma"><VendorSelect vendors={L.vendors} value={cur.vendor_id} /></F>
                  <F l="Kişi"><PersonSelect people={L.people} name="assignee_id" value={cur.assignee_id} /></F>
                </div>
                <button className="btn-ghost">Kaydet</button>
              </form>)}
            <Props rows={[
              ['Lokasyon', L.loc[cur.location_id] ? <Link href={`${QC}/loc/${cur.location_id}`} className="text-gold">{L.loc[cur.location_id].code} · {L.loc[cur.location_id].name}</Link> : cur.location_text],
              ['Alt sistem', L.sys[cur.system_id]?.code], ['Firma', L.vn[cur.vendor_id]], ['Düzeltecek', L.who[cur.assignee_id]], ['Punch yöneticisi', L.who[cur.manager_id]], ['Onaylayıcı', L.who[cur.approver_id]],
              ['Termin', cur.due_date], ['Kök neden', (rc ?? []).find((r: any) => r.code === cur.root_cause)?.name], ['Maliyet', cur.cost_est ? `${Number(cur.cost_est).toLocaleString('tr-TR')} ${cur.currency}${cur.backcharge ? ' · back-charge' : ''}` : null],
              ['Kaynak', cur.inspection_id ? 'Muayene kontrol listesi' : 'Saha'], ['Açan', L.who[cur.created_by]], ['Kontrole hazır', cur.ready_at?.slice(0, 16).replace('T', ' ')], ['Kapanış', cur.closed_at ? `${cur.closed_at.slice(0, 10)} · ${L.who[cur.closed_by] ?? ''}` : null],
            ]} />
            <form action={movePunch.bind(null, cur.number)} className="card space-y-2 p-3"><input type="hidden" name="back" value={keep({ id: cur.number })} /><input type="hidden" name="deduct_form" value="1" />
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Back-charge · hakediş kesintisi</p>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="backcharge" defaultChecked={cur.backcharge} className="h-4 w-4" /> Firmaya yansıt (back-charge)</label>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="deduct" defaultChecked={cur.deduct} className="h-4 w-4" /> Hakedişten düş</label>
              <div className="grid grid-cols-2 gap-2">
                <F l="Tahmini maliyet"><input name="cost_est" defaultValue={cur.cost_est ?? ''} inputMode="decimal" className="input" /></F>
                <F l="Kesinti tutarı"><input name="deduct_amount" defaultValue={cur.deduct_amount ?? ''} inputMode="decimal" placeholder="boşsa maliyet" className="input" /></F>
                <F l="Taşeron sözleşmesi (PO)" className="col-span-2"><select name="po_id" defaultValue={cur.po_id ?? ''} className="input"><option value="">—</option>{(myPos.length ? myPos : pos ?? []).map((o: any) => <option key={o.id} value={o.id}>{o.number} · {o.title}</option>)}</select></F>
              </div>
              <button className="btn-ghost" disabled={!!cur.hakedis_id}>Kaydet</button>
            </form>
            {cur.deduct && cur.backcharge && (cur.hakedis_id ? (
              <form action={deductPunch.bind(null, cur.number)} className="flex items-center gap-2 rounded-lg border border-ok/50 bg-ok/10 px-3 py-2 text-[13px]"><input type="hidden" name="undo" value="1" />
                <span className="flex-1">Hakedişten düşüldü: {Number(cur.deduct_amount).toLocaleString('tr-TR')} {cur.currency} · {String(cur.deducted_at).slice(0, 10)}</span>
                <Link href={`/app/cost/progress-payments/${cur.hakedis_id}`} className="text-[12px] text-gold">Hakediş →</Link><button className="text-[12px] text-muted hover:text-danger">Geri al</button></form>
            ) : (
              <form action={deductPunch.bind(null, cur.number)} className="flex flex-wrap items-end gap-2">
                <F l="Kesintinin düşüleceği hakediş" className="min-w-[220px] flex-1"><select name="hakedis_id" required className="input"><option value="">—</option>{(hks ?? []).filter((h: any) => !cur.po_id || h.po_id === cur.po_id).map((h: any) => <option key={h.id} value={h.id}>{(pos ?? []).find((o: any) => o.id === h.po_id)?.number ?? 'PO'} · {h.period_no}. hakediş · {h.status === 'draft' ? 'taslak' : 'onay bekliyor'}</option>)}</select></F>
                <button className="btn-gold">Hakedişe kesinti ekle</button>
                <p className="w-full text-[11px] text-muted">Tutar hakedişin “diğer kesintiler” kalemine eklenir, nota punch no yazılır; bir punch bir kez düşülür. Onaylanmış hakedişe eklenmez.</p>
              </form>))}
            {cur.ncr_id ? <Link href={`/app/site/ncr/${cur.ncr_id}`} className="btn-ghost w-full">Bağlı NCR'ı aç</Link>
              : <form action={ncrFromPunch.bind(null, cur.number)}><button className="btn-ghost w-full">Tekrarlayan / ciddi: NCR'a yükselt</button></form>}
          </div>
        </SidePanel>)}
    </div>
  );
}
