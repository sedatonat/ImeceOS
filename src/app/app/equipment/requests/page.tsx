import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { ASG_NEXT, ASG_STATUS, PRIORITY, REQ_STATUS, addDays, daysBetween, pill, rateLabel, rates, today } from '@/lib/equipment';
import { Empty, Field, Flash, Head, NotInstalled, Pill, lookups, pjName } from '../ui';
import { cancelRequest, createRequest, decideRequest, moveAssignment } from '../actions';

export const dynamic = 'force-dynamic';

/**
 * Talep → karar → tahsis → sevk (Tenna "reservations / dispatch", B2W Schedule).
 * Proje kullanıcısı talep açar; departman özmaldan tahsis eder ya da dış kiralama kararı verir (Procurement'ta MR, P-01).
 */
export default async function Requests({ searchParams: sp }: { searchParams: { ok?: string; err?: string; warn?: string; v?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today(), d0 = addDays(t, -14), span = 56;
  const [rq, as, sg, cp, wp, cc, dept] = await Promise.all([
    supabase.from('eq_requests').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('eq_assets').select('id, code, name, class_code, status, project_id, ownership').neq('status', 'DISPOSED').order('code'),
    supabase.from('eq_assignments').select('*').not('status', 'eq', 'CANCELLED').or(`end_date.gte.${d0},end_date.is.null,status.in.(PLANNED,MOBILIZING,ON_SITE,DEMOBILIZING)`).order('start_date'),
    supabase.from('eq_asset_compliance').select('asset_id, locked'),
    supabase.from('wps_nodes').select('code, name').order('code'),
    supabase.from('cost_codes').select('code, name').order('code'),
    supabase.rpc('eq_is_dept'),
  ]);
  const assets = (as.data ?? []).filter((a: any) => L.cls[a.class_code]?.grp !== 'TOOL');
  const A = Object.fromEntries(assets.map((a: any) => [a.id, a]));
  const locked = new Set((cp.data ?? []).filter((c: any) => c.locked).map((c: any) => c.asset_id));
  const busy = new Set((sg.data ?? []).filter((x: any) => ['PLANNED', 'MOBILIZING', 'ON_SITE', 'DEMOBILIZING'].includes(x.status)).map((x: any) => x.asset_id));
  const open = (rq.data ?? []).filter((r: any) => ['REQUESTED', 'APPROVED', 'PARTIAL'].includes(r.status));
  const done = (rq.data ?? []).filter((r: any) => !['REQUESTED', 'APPROVED', 'PARTIAL'].includes(r.status));
  const moving = (sg.data ?? []).filter((x: any) => ['PLANNED', 'MOBILIZING', 'DEMOBILIZING'].includes(x.status));
  const isDept = !!dept.data;
  const board = assets.filter((a: any) => (sg.data ?? []).some((x: any) => x.asset_id === a.id)).slice(0, 60);
  const col = (d: string) => Math.max(0, Math.min(span, daysBetween(d0, d)));

  return (
    <div className="min-w-0">
      <Head kicker="talepler · tahsis · sevk" title="Ekipman talepleri ve sevk" sub="Proje ekibi ihtiyacı (sınıf, adet, tarih, WPS, maliyet kodu) yazar. Departman uygun ve kilitsiz bir özmal ekipman tahsis eder; yoksa dış kiralama kararı verir ve Procurement'ta MR açılır.">
        <Link href="?v=board" className={sp.v === 'board' ? 'btn-gold' : 'btn-ghost'}>Sevk panosu</Link>
        <Link href="?" className={sp.v !== 'board' ? 'btn-gold' : 'btn-ghost'}>Talepler</Link>
      </Head>
      <Flash sp={sp} />
      {sp.v === 'board' ? (
        <div className="p-4 sm:p-6">
          <div className="overflow-x-auto rounded-xl border border-border">
            <div className="min-w-[1100px]">
              <div className="grid border-b border-border bg-surface-2 text-[10px] text-muted" style={{ gridTemplateColumns: `220px repeat(${span}, 1fr)` }}>
                <div className="px-2 py-1">Ekipman</div>
                {Array.from({ length: span }, (_, i) => { const d = addDays(d0, i); return <div key={i} className={`border-s border-border/50 py-1 text-center ${d === t ? 'bg-gold/20 text-ink' : ''}`}>{new Date(d + 'T12:00:00Z').getUTCDay() === 1 ? d.slice(5) : ''}</div>; })}
              </div>
              {board.map((a: any) => (
                <div key={a.id} className="relative grid border-b border-border/50 text-[11px]" style={{ gridTemplateColumns: `220px repeat(${span}, 1fr)` }}>
                  <Link href={`/app/equipment/assets/${a.code}?tab=assign`} className="truncate px-2 py-1.5 hover:text-gold"><span className="font-mono">{a.code}</span> {locked.has(a.id) && <span className="text-danger">●</span>}</Link>
                  {Array.from({ length: span }, (_, i) => <div key={i} className={`border-s border-border/30 ${addDays(d0, i) === t ? 'bg-gold/10' : ''}`} />)}
                  {(sg.data ?? []).filter((x: any) => x.asset_id === a.id).map((x: any) => {
                    const s = col(x.actual_start ?? x.start_date), e = col(x.actual_end ?? x.end_date ?? addDays(t, span));
                    if (e <= 0 || s >= span) return null;
                    return <div key={x.id} title={`${x.number} · ${pjName(L.pj[x.project_id])}`} className={`absolute top-1 h-5 truncate rounded px-1 text-[10px] leading-5 ${x.status === 'ON_SITE' ? 'bg-gold/70 text-on-gold' : x.status === 'RETURNED' ? 'bg-surface-2 text-muted' : 'bg-sky-500/60 text-white'}`}
                      style={{ left: `calc(220px + (100% - 220px) * ${s / span})`, width: `calc((100% - 220px) * ${Math.max(1, e - s) / span})` }}>{L.pj[x.project_id]?.job_no} · {x.wps_code}</div>;
                  })}
                </div>))}
            </div>
          </div>
          <p className="mt-2 text-[11px] text-muted">Sarı: sahada · mavi: planlı / yolda · gri: iade edildi · kırmızı nokta: kilitli ekipman. Bugün vurgulu sütun.</p>
        </div>
      ) : (
        <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[1fr_360px]">
          <section className="min-w-0 space-y-4">
            <p className="font-semibold">Açık talepler <span className="text-muted">{open.length}</span></p>
            {open.length ? open.map((r: any) => {
              const cand = assets.filter((a: any) => a.class_code === r.class_code && !busy.has(a.id) && a.status === 'AVAILABLE');
              return (
                <div key={r.id} className="card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><p className="font-semibold"><span className="font-mono">{r.number}</span> · {r.qty}× {L.cls[r.class_code]?.name}</p>
                      <p className="text-[13px] text-muted">{pjName(L.pj[r.project_id])} · {r.need_from} → {r.need_to ?? 'açık'} · WPS {r.wps_code ?? '—'} · maliyet kodu {r.cost_code ?? '—'}{r.operator_required ? ' · operatörlü' : ''} · {r.requested_name ?? ''}</p>
                      {r.description && <p className="mt-1 text-[13px]">{r.description}</p>}
                      {r.decision_note && <p className="mt-1 text-[12px] text-gold">{r.decision_note}{r.mr_code ? ` · MR ${r.mr_code}` : ''}</p>}</div>
                    <div className="flex gap-1.5"><Pill p={pill(PRIORITY, r.priority)} /><Pill p={pill(REQ_STATUS, r.status)} /></div>
                  </div>
                  {isDept ? (
                    <div className="mt-3 grid gap-2 lg:grid-cols-3">
                      <form action={decideRequest.bind(null, r.id)} className="rounded-lg border border-border p-2 lg:col-span-2">
                        <input type="hidden" name="decision" value="OWN" />
                        <p className="kicker mb-1">Özmal / filodan tahsis</p>
                        <div className="flex gap-2">
                          <select name="asset_id" className="input">{cand.length ? cand.map((a: any) => <option key={a.id} value={a.id} disabled={locked.has(a.id)}>{a.code} · {a.name}{locked.has(a.id) ? ' · KİLİTLİ' : ''} · {rateLabel(rates(a, L.cls[a.class_code]))}</option>) : <option value="">Boşta uygun ekipman yok</option>}</select>
                          <button className="btn-gold shrink-0" disabled={!cand.some((a: any) => !locked.has(a.id))}>Tahsis et</button>
                        </div>
                        <input name="note" className="input mt-2" placeholder="Not (sevk tarihi, nakliye…)" />
                      </form>
                      <form action={decideRequest.bind(null, r.id)} className="space-y-2 rounded-lg border border-border p-2">
                        <p className="kicker">Dış kiralama / ret</p>
                        <input name="mr_code" className="input" placeholder="MR kodu (boşsa yeni MR ekranı)" />
                        <div className="flex gap-2"><button name="decision" value="RENT" className="btn-ghost flex-1">Kirala</button><button name="decision" value="REJECT" className="btn-danger flex-1">Ret</button></div>
                      </form>
                    </div>
                  ) : r.status === 'REQUESTED' && <form action={cancelRequest.bind(null, r.id)} className="mt-2"><button className="text-[12px] text-danger">Talebi geri çek</button></form>}
                </div>);
            }) : <Empty t="Açık talep yok." />}

            <p className="pt-2 font-semibold">Sevk bekleyen / yoldaki tahsisler <span className="text-muted">{moving.length}</span></p>
            {moving.length ? <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full min-w-[820px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{['No', 'Ekipman', 'Proje', 'Plan', 'Sefer', 'Durum', ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{moving.map((x: any) => (
                <tr key={x.id} className="border-t border-border/70"><td className="px-3 py-2 font-mono">{x.number}</td><td className="px-3 py-2"><Link className="text-gold" href={`/app/equipment/assets/${A[x.asset_id]?.code}`}>{A[x.asset_id]?.code}</Link> {locked.has(x.asset_id) && <span className="pill border-danger/60 text-danger">Kilitli</span>}</td>
                  <td className="px-3 py-2">{pjName(L.pj[x.project_id])}</td><td className="px-3 py-2">{x.start_date}</td><td className="px-3 py-2">{x.trip_code ?? <Link className="text-gold" href="/app/requisitions/new">taşıma MR'ı aç</Link>}</td>
                  <td className="px-3 py-2"><Pill p={pill(ASG_STATUS, x.status)} /></td>
                  <td className="px-3 py-2">{isDept && <div className="flex flex-wrap gap-2">{(ASG_NEXT[x.status] ?? []).map(([s, l]) => <form key={s} action={moveAssignment.bind(null, x.id, s, '/app/equipment/requests')}><button className="text-[12px] text-gold">{l}</button></form>)}</div>}</td></tr>))}</tbody></table></div> : <Empty t="Sevk bekleyen tahsis yok." />}

            {done.length > 0 && <details className="card p-4"><summary className="cursor-pointer font-semibold">Kapanan talepler · {done.length}</summary>
              <ul className="mt-2 space-y-1 text-[13px]">{done.map((r: any) => <li key={r.id} className="flex justify-between gap-2"><span>{r.number} · {L.pj[r.project_id]?.job_no} · {r.qty}× {L.cls[r.class_code]?.name}{r.source ? ` · ${r.source === 'RENT' ? 'dış kiralama' : 'özmal'}` : ''}{r.mr_code ? ` · ${r.mr_code}` : ''}</span><Pill p={pill(REQ_STATUS, r.status)} /></li>)}</ul></details>}
          </section>

          <form action={createRequest} className="card h-fit space-y-2 p-4">
            <p className="font-semibold">Yeni ekipman talebi</p>
            <p className="text-[12px] text-muted">Projeden herkes açabilir. Maliyet, seçilen WPS ve maliyet koduna iç kira olarak yansır.</p>
            <Field l="Proje"><select name="project_id" required className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{pjName(p)}</option>)}</select></Field>
            <Field l="Ekipman sınıfı"><select name="class_code" required className="input">{L.classes.filter((c: any) => c.grp !== 'TOOL').map((c: any) => <option key={c.code} value={c.code}>{c.name} · {rateLabel(rates({}, c))}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-2"><Field l="Adet"><input name="qty" type="number" min={1} defaultValue={1} className="input" /></Field><Field l="Öncelik"><select name="priority" defaultValue="NORMAL" className="input">{['LOW', 'NORMAL', 'HIGH', 'URGENT'].map((k) => <option key={k} value={k}>{PRIORITY[k].l}</option>)}</select></Field>
              <Field l="Başlangıç"><DateField name="need_from" required defaultValue={addDays(t, 7)} className="input" /></Field><Field l="Bitiş"><DateField name="need_to" className="input" /></Field>
              <Field l="WPS"><select name="wps_code" className="input"><option value="">—</option>{(wp.data ?? []).map((w: any) => <option key={w.code} value={w.code}>{w.code} · {w.name}</option>)}</select></Field>
              <Field l="Maliyet kodu"><select name="cost_code" className="input"><option value="">—</option>{(cc.data ?? []).map((w: any) => <option key={w.code} value={w.code}>{w.code} · {w.name}</option>)}</select></Field></div>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="operator_required" /> Operatör de gerekli</label>
            <Field l="Açıklama"><textarea name="description" rows={3} className="input" placeholder="İş, kapasite, saha koşulu, erişim…" /></Field>
            <button className="btn-gold w-full">Talebi gönder</button>
          </form>
        </div>
      )}
    </div>
  );
}
