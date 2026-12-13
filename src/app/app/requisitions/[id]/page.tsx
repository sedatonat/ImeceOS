import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import DocExtras, { MR_TABS } from '@/components/DocExtras';
import Status from '@/components/Status';
import { Bar, DetailLayout, Pill, Props, Section, Stepper, type Step } from '@/components/ui';
import StockPicker from '@/components/StockPicker';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { roleLabel } from '@/lib/approval';
import { ROLES } from '@/lib/master';
import { MAT_TYPE, URGENCY } from '@/lib/grids';
import { addLine, removeLine, issueForApproval, decide, revoke, claimForEdit, revise, closeMr, updateMr, addApprover, toggleBlock } from '../actions';
import { createRfqFromMr } from '../../rfq/actions';
import Reminders from '@/components/Reminders';
import ConfirmButton from '@/components/ConfirmButton';

const DOT: Record<string, string> = { approved: 'bg-ok', declined: 'bg-danger', suspended: 'bg-danger' };

export default async function MrDetail({ params, searchParams }: { params: { id: string }; searchParams: Record<string, string | undefined> }) {
  const { supabase, user } = await requireActive();
  const { data: mr } = await supabase.from('mr').select('*, projects(job_no, name)').eq('id', params.id).maybeSingle();
  if (!mr) notFound();
  const view = searchParams.gorunum ?? 'guncel';
  const { data: workItems } = await supabase.from('work_items').select('code, name').order('code');
  const [{ data: lines }, { data: steps }, { data: balance }, { data: people }, { data: blios }, { data: stock }, { data: units }, { data: ccodes }, { data: lastAudit }] = await Promise.all([
    supabase.from('mr_lines_r').select('*').eq('mr_id', mr.id).order('item_no'),
    supabase.from('mr_approvals').select('*').eq('mr_id', mr.id).order('step'),
    supabase.from('mr_line_balance').select('*').eq('mr_id', mr.id),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('budget_items').select('code, name').order('code'),
    supabase.from('stock_codes').select('code, description, unit').neq('status', 'closed').order('code').limit(3000),
    supabase.from('units').select('code, name').order('code'),
    mr.budget_item ? supabase.from('budget_cost_codes').select('cost_code, cost_codes(name)').eq('budget_code', mr.budget_item) : supabase.from('cost_codes').select('cost_code:code, name').limit(500),
    supabase.from('audit_log').select('actor_email, at').eq('target', mr.number).order('at', { ascending: false }).limit(1),
  ]);
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const bal = new Map((balance ?? []).map((b: any) => [b.mr_line_id, b]));
  const shown = (lines ?? []).filter((l) => (view === 'nihai' ? !l.deleted : view === 'tum' ? true : l.rev === mr.rev));
  const isOwner = mr.originator === user.id;
  const draft = mr.status === 'draft';
  const next = (steps ?? []).find((s) => s.decision === 'waiting' || s.decision === 'suspended');
  const lastDone = [...(steps ?? [])].reverse().find((s) => s.decision !== 'waiting');
  const total = shown.filter((l) => !l.deleted).reduce((s, l) => s + Number(l.qty) * Number(l.est_unit_price ?? 0), 0);
  const originatorEmail = (people ?? []).find((p) => p.id === mr.originator)?.email ?? '';
  const ccList = (ccodes ?? []).map((c: any) => ({ code: c.cost_code, name: c.cost_codes?.name ?? c.name ?? '' }));
  const tab = searchParams.sekme ?? 'ana';
  // Yaşam döngüsü (U-09): Taslak → onay zinciri → onaylı → sipariş → kapalı
  const nSteps = (steps ?? []).length, nOk = (steps ?? []).filter((x) => x.decision === 'approved').length;
  const qtyAll = (balance ?? []).reduce((a: number, b: any) => a + Number(b.ordered ?? 0) + Number(b.remaining ?? 0), 0);
  const qtyOrd = (balance ?? []).reduce((a: number, b: any) => a + Number(b.ordered ?? 0), 0);
  const ordPct = qtyAll ? Math.round((qtyOrd / qtyAll) * 100) : 0;
  const st = mr.status as string;
  const life: Step[] = [
    { label: 'Taslak', sub: fmtDate(mr.created_at), state: st === 'draft' ? 'current' : 'done' },
    { label: 'Onay zinciri', sub: nSteps ? `${nOk}/${nSteps} onay` : 'kurulmadı', state: st === 'declined' || st === 'suspended' ? 'bad' : st === 'waiting' ? 'current' : st === 'draft' ? 'todo' : 'done' },
    { label: 'Onaylı', sub: next ? `sırada: ${roleLabel(next.role_name)}` : undefined, state: ['approved', 'closed'].includes(st) ? (ordPct > 0 || st === 'closed' ? 'done' : 'current') : 'todo' },
    { label: 'Sipariş', sub: qtyAll ? `%${ordPct} siparişli` : undefined, state: ordPct >= 100 ? 'done' : ordPct > 0 ? 'current' : 'todo' },
    { label: 'Kapalı', state: st === 'closed' ? 'done' : 'todo' },
  ];

  return (
    <div>
      <PageHead title={mr.title} back={{ href: '/app/requisitions', label: 'Malzeme talepleri' }}
        status={<><Status s={mr.status} mark />{mr.urgency !== 'normal' && <Pill tone={mr.urgency === 'critical' ? 'danger' : 'warn'}>{URGENCY.find(([k]) => k === mr.urgency)?.[1]}</Pill>}</>}
        cells={[['Talep', <span key="n" className="code">{mr.number}</span>], ['Proje', (mr as any).projects?.job_no], ['Sahip', who(mr.originator)], ['Rev', mr.rev], ['ROS', mr.ros_date ? fmtDate(mr.ros_date) : '—'], ['Tahmini', <span key="t" className="num">{fmtNum(total)}</span>]]}
        meta={<><span className="code text-ink">{mr.number} · Rev {mr.rev}</span><span>{(mr as any).projects?.job_no} {(mr as any).projects?.name}</span><span>Talep sahibi {who(mr.originator)}</span>{mr.ros_date && <span>ROS {fmtDate(mr.ros_date)}</span>}<span>Tah. {fmtNum(total)}</span></>}>
        {/* Başlık kuralı: 1 ana + 2 ikincil görünür, gerisi "Diğer"de. Sıra = önem sırası (önce durumun işleri, sonra çıktılar). */}
        {draft && isOwner && <form action={issueForApproval}><input type="hidden" name="id" value={mr.id} /><button className="btn-gold">Onaya gönder</button></form>}
        {(mr.status === 'waiting' || mr.status === 'declined') && isOwner && <form action={claimForEdit}><input type="hidden" name="id" value={mr.id} /><button className="btn-ghost">Düzenleme için geri al</button></form>}
        {mr.status === 'approved' && !mr.blocked && (
          <>
            <Link href={`/app/orders/new?mr=${mr.id}`} className="btn-gold">Sipariş oluştur</Link>
            <form action={createRfqFromMr}><input type="hidden" name="mr_id" value={mr.id} /><button className="btn-ghost">Teklif talebi (RFQ) aç</button></form>
            <form action={revise}><input type="hidden" name="id" value={mr.id} /><button className="btn-ghost">Revize et</button></form>
          </>
        )}
        <a href={`/api/print/mr/${mr.id}`} target="_blank" className="btn-ghost">Yazdır</a>
        <Link href={`/app/requisitions/${mr.id}?sekme=durum`} className="btn-ghost">Kalem durum raporu</Link>
        <a href={`/api/rfp/${mr.id}`} className="btn-ghost" title="Teklif isteme (RFP) Excel dosyası">RFP (Excel)</a>
        <a href={`mailto:${originatorEmail}?subject=${encodeURIComponent(mr.number + ' · ' + mr.title)}`} className="btn-ghost">Talep sahibine e-posta</a>
        {mr.status !== 'closed' && <form action={closeMr}><input type="hidden" name="id" value={mr.id} /><ConfirmButton title="Talep kapatılsın mı?" message="Kapalı talepten sipariş ya da teklif talebi açılamaz; kalan miktarlar iptal sayılır. Kapatma geri alınmaz." confirmLabel="Talebi kapat" reason={{ name: 'reason', label: 'Kapatma gerekçesi', placeholder: 'ör. İhtiyaç kalmadı, başka talepten karşılandı' }}>Talebi kapat</ConfirmButton></form>}
      </PageHead>
      {mr.blocked && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-sm text-danger">Bloke: {mr.block_note}</p>}
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={life} /></div>
      <Tabs base={`/app/requisitions/${mr.id}`} tabs={[...MR_TABS, ['durum', 'Kalem durum raporu']]} cur={tab} />
      {tab !== 'ana' ? <DocExtras supabase={supabase} t="mr" doc={mr} tab={tab} sp={searchParams} /> : (
      <DetailLayout
        main={<>
        <section className="card p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="me-auto text-[14px] font-semibold">Kalemler <span className="ms-1 text-[12px] font-normal text-muted">{shown.filter((l) => !l.deleted).length}</span></p>
            <span className="seg">{[['guncel', 'Güncel'], ['nihai', 'Nihai kümülatif'], ['tum', 'Tüm revizyonlar']].map(([k, l]) => (
              <Link key={k} href={`?gorunum=${k}`} scroll={false} className={view === k ? 'on' : ''}>{l}</Link>
            ))}</span>
            <Link href={`?sekme=gecmis&gecmis=rev`} className="pill border-border text-muted">Güncel rev. geçmişi</Link>
            <Link href={`?sekme=gecmis&gecmis=tum`} className="pill border-border text-muted">Tüm rev. kümülatif geçmiş</Link>
            <Link href={`?sekme=hizli`} className="pill border-border text-muted">Hızlı düzenleme</Link>
            <Link href={`?sekme=siparis`} className="pill border-border text-muted">PO kalemleri</Link>
            <a href={`/api/lines/mr/${mr.id}`} className="pill border-border text-muted">⤓ Excel</a>
          </div>
          <div className="-mx-4 mt-3 overflow-x-auto">
            <table className="tbl min-w-full">
              <thead><tr><th>#</th><th>Rev</th><th>Tanım</th><th>Tip</th><th>Stok / maliyet</th><th className="text-end">Miktar</th><th>Birim</th><th className="text-end">Tah. fiyat</th><th>Alıcı</th><th className="text-end">Siparişli / kalan</th><th>ROS</th><th /></tr></thead>
              <tbody>
                {shown.map((l) => {
                  const b: any = bal.get(l.id);
                  return (
                    <tr key={l.id} className={l.deleted ? 'text-muted line-through' : ''}>
                      <td className="font-mono">{fmtNum(l.item_no)}</td><td>{l.rev}</td>
                      <td className="min-w-[220px]">{l.description}<span className="block text-[11px] text-muted">{[l.tag_no && 'Tag ' + l.tag_no, l.drawing_no && 'Çzm ' + l.drawing_no, l.manufacturer, l.notes].filter(Boolean).join(' · ')}</span></td>
                      <td className="text-[12px] text-muted">{MAT_TYPE.find(([k]) => k === l.material_type)?.[1] ?? l.material_type}</td>
                      <td className="font-mono text-[11px] text-muted">{l.stock_code ?? '—'}<br />{l.cost_code ?? '—'}</td>
                      <td className="num">{fmtNum(l.qty, 3)}</td><td>{l.unit}{l.entered_unit ? <span className="block text-[10px] text-muted" title="Girilen birim stok koduna çevrildi">girilen {fmtNum(l.entered_qty, 3)} {l.entered_unit}</span> : null}</td>
                      <td className="num">{fmtNum(l.est_unit_price)} <span className="text-muted">{l.currency}</span></td>
                      <td className="text-[12px]">{l.buyer ? who(l.buyer) : '—'}</td>
                      <td className="num min-w-[120px]">{b ? <span className="block"><span className="block">{fmtNum(b.ordered, 3)} / {fmtNum(b.remaining, 3)}</span><span className="mt-1 block"><Bar value={Number(b.ordered)} max={Math.max(Number(b.ordered) + Number(b.remaining), 1)} tone={Number(b.remaining) <= 0 ? 'ok' : 'gold'} h={4} /></span></span> : '—'}</td>
                      <td>{fmtDate(l.ros_date)}</td>
                      <td>{!l.deleted && draft && <form action={removeLine}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="mr_id" value={mr.id} /><ConfirmButton className="text-[12px] text-danger" title={`Kalem ${fmtNum(l.item_no)} kaldırılsın mı?`} message={<>“{l.description}” bu revizyondan çıkarılır; geçmişte üstü çizili görünür.</>} confirmLabel="Kalemi kaldır">Kaldır</ConfirmButton></form>}</td>
                    </tr>
                  );
                })}
                {shown.length === 0 && <tr><td colSpan={12} className="py-10 text-center text-muted">Bu görünümde kalem yok. {draft && 'Aşağıdan ekleyin ya da "Satır listesi yükle" sekmesinden Excel yükleyin.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-end text-sm text-muted">Tahmini toplam: <span className="text-ink">{fmtNum(total)}</span></p>

          {draft && (
            <details className="mt-4" open={shown.length === 0}><summary className="btn-ghost cursor-pointer list-none">+ Kalem ekle</summary>
            <form action={addLine} data-reset className="mt-3 space-y-3 rounded-xl border border-dashed border-border p-4">
              <input type="hidden" name="mr_id" value={mr.id} />
              {/* Felsefe 2: üç temel alan görünür; gerisi "Ek bilgiler" altında katlı. Stok kodu seçilirse birim koddan gelir. */}
              <div className="grid gap-3 sm:grid-cols-6">
                <div className="sm:col-span-4"><label className="label" htmlFor="ml-desc">Tanım *</label><input id="ml-desc" name="description" required className="input" placeholder="ör. NPS 4 karbon çelik boru, SCH40" /></div>
                <div><label className="label" htmlFor="ml-qty">Miktar *</label><input id="ml-qty" name="qty" required inputMode="decimal" className="input" /></div>
                <div><label className="label" htmlFor="ml-unit">Birim</label><select id="ml-unit" name="unit" defaultValue="EA" className="input">{(units ?? []).map((u) => <option key={u.code} value={u.code}>{u.code} · {u.name}</option>)}</select></div>
              </div>
              <details className="group rounded-lg border border-border/70 px-3 py-2">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium"><span aria-hidden className="text-muted transition group-open:rotate-90">›</span>Ek bilgiler <span className="text-[12px] font-normal text-muted">stok ve maliyet kodu, fiyat, ROS, alıcı, teknik bilgiler</span></summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-6">
                  <div className="sm:col-span-2"><label className="label">Stok kodu <span className="normal-case">(birim koddan gelir)</span></label><StockPicker codes={stock ?? []} /></div>
                  <div><label className="label">Malzeme tipi</label><select name="material_type" className="input">{MAT_TYPE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                  <div><label className="label">Maliyet kodu {mr.budget_item && <span className="normal-case">(BLIO {mr.budget_item})</span>}</label>
                    <input name="cost_code" list="dl-cc" className="input font-mono" autoComplete="off" /><datalist id="dl-cc">{ccList.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</datalist></div>
                  <div><label className="label">Tah. birim fiyat</label><input name="est_unit_price" inputMode="decimal" className="input" /></div>
                  <div><label className="label">Para</label><select name="currency" className="input"><option>TRY</option><option>USD</option><option>EUR</option></select></div>
                  <div><label className="label">ROS</label><DateField name="ros_date" defaultValue={mr.ros_date ?? ''} className="input" /></div>
                  <div><label className="label">WPS</label><input name="wps_code" defaultValue={mr.wps_code ?? ''} className="input font-mono" /></div>
                  <div><label className="label">Alıcı</label><select name="buyer" className="input"><option value="">—</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select></div>
                  <div><label className="label">Kalem no</label><input name="item_no" placeholder="otomatik · 2.10 araya" className="input" /></div>
                  <div><label className="label">Ortak iş kalemi</label><input name="work_code" list="dl-wi" placeholder="18.01.02" className="input font-mono" autoComplete="off" /><datalist id="dl-wi">{(workItems ?? []).map((w: any) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist></div>
                  <div className="sm:col-span-2"><label className="label">Not</label><input name="notes" className="input" /></div>
                  <div><label className="label">Tag no</label><input name="tag_no" className="input" /></div>
                  <div><label className="label">Çizim no</label><input name="drawing_no" className="input" /></div>
                  <div><label className="label">Üretici</label><input name="manufacturer" className="input" /></div>
                  <div><label className="label">Tedarikçi parça no</label><input name="supplier_part_no" className="input" /></div>
                  <div><label className="label">Malzeme bilgisi</label><input name="material_info" className="input" /></div>
                  <div><label className="label">Sistem kodu</label><input name="system_code" className="input" /></div>
                  <div><label className="label">Ölçü</label><input name="size_info" className="input" /></div>
                </div>
              </details>
              <div className="flex justify-end"><button className="btn-gold">+ Kalem ekle</button></div>
            </form></details>
          )}
        </section>
        <Section title="Talep bilgileri" sub={draft ? 'Taslakta düzenlenebilir' : 'Onaya çıktıktan sonra yalnız revizyonla değişir'}>
        <form action={updateMr} className="grid gap-4 text-sm sm:grid-cols-3">
          <input type="hidden" name="id" value={mr.id} />
          <div className="rounded-lg border border-border/60 p-3">
            <p className="kicker">MR no</p>
            <div className="mt-2 grid grid-cols-5 gap-1 text-center text-[11px]">
              {[['Job', mr.job_no], ['Div', mr.division], ['Tip', mr.mr_type], ['Emtia', mr.commodity], ['Sıra', String(mr.seq).padStart(5, '0')]].map(([l, v]) => <div key={l}><p className="text-muted">{l}</p><p className="rounded bg-surface-2 py-1 font-mono">{v}</p></div>)}
            </div>
            <p className="mt-2 text-[11px] text-muted">Rev {mr.rev} · Numara değiştir sekmesinden</p>
            <p className="kicker mt-3">Durum</p>
            <p className="mt-1 flex items-center gap-2"><Status s={mr.status} /><span className="text-[12px] text-muted">açılış {fmtDateTime(mr.created_at)}</span></p>
            <p className="text-[12px] text-muted">Son güncelleme {fmtDateTime(mr.updated_at)}{lastAudit?.[0] ? ` · ${lastAudit[0].actor_email}` : ''}</p>
          </div>
          <div className="space-y-2">
            <p className="kicker">Açıklamalar</p>
            <input name="title" defaultValue={mr.title} disabled={!draft} className="input" />
            <textarea name="remarks" defaultValue={mr.remarks ?? ''} placeholder="Açıklama" disabled={!draft} rows={2} className="input" />
            <textarea name="private_note" defaultValue={mr.private_note ?? ''} placeholder="Özel not (yalnız iç ekip)" disabled={!draft} rows={2} className="input" />
          </div>
          <div className="space-y-2">
            <p className="kicker">Talep sahibi</p>
            <p>{who(mr.originator)}</p>
            <label className="label">B.L.I.O {mr.issued_once && <span className="normal-case text-warn">(kilitli)</span>}</label>
            <select name="budget_item" defaultValue={mr.budget_item ?? ''} disabled={!draft || mr.issued_once} className="input"><option value="">—</option>{(blios ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {b.name}</option>)}</select>
            {mr.issued_once && <input type="hidden" name="budget_item" value={mr.budget_item ?? ''} />}
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label">ROS</label><DateField name="ros_date" defaultValue={mr.ros_date ?? ''} disabled={!draft} className="input" /></div>
              <div><label className="label">WPS</label><input name="wps_code" defaultValue={mr.wps_code ?? ''} disabled={!draft} className="input font-mono" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select name="urgency" defaultValue={mr.urgency} disabled={!draft} className="input">{URGENCY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name="urgency_reason" defaultValue={mr.urgency_reason ?? ''} placeholder="Aciliyet gerekçesi" disabled={!draft} className="input" />
            </div>
          </div>
          {draft && <div className="flex justify-end border-t border-border pt-3 sm:col-span-3"><button className="btn-gold">MR'ı kaydet</button></div>}
        </form>
        </Section>
        </>}
        rail={<>
        <Props title="Özet" rows={[
          ['Proje', (mr as any).projects ? `${(mr as any).projects.job_no} · ${(mr as any).projects.name}` : '—'],
          ['Talep sahibi', who(mr.originator)],
          ['BLIO', mr.budget_item ?? '—'],
          ['WPS', mr.wps_code ? <span className="code">{mr.wps_code}</span> : '—'],
          ['ROS', fmtDate(mr.ros_date)],
          ['Aciliyet', <Pill key="u" tone={mr.urgency === 'critical' ? 'danger' : mr.urgency === 'urgent' ? 'warn' : 'muted'}>{URGENCY.find(([k]) => k === mr.urgency)?.[1] ?? mr.urgency}</Pill>],
          ['Tah. toplam', <span key="t" className="font-semibold tabular-nums">{fmtNum(total)}</span>],
          ['Sipariş', qtyAll ? <span key="o" className="flex items-center gap-2"><Bar value={ordPct} /><span className="text-[12px] tabular-nums">%{ordPct}</span></span> : '—'],
          ['Güncelleme', <span key="g" className="text-[12px]">{fmtDateTime(mr.updated_at)}{lastAudit?.[0] ? <span className="block text-muted">{lastAudit[0].actor_email}</span> : null}</span>],
        ]} />
        <section className="card p-4">
          <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">Onay zinciri</p>{nSteps > 0 && <span className="text-[12px] text-muted">{nOk}/{nSteps}</span>}</div>
          {(steps ?? []).length === 0 && <p className="mt-3 text-sm text-muted">Henüz onaya çıkmadı. Yalnız talep sahibi, en az bir satırla onaya çıkarabilir. Zincir onay matrisinden (tutar eşiğiyle) kurulur.</p>}
          <ol className="mt-4 space-y-0">
            {(steps ?? []).map((s, i, arr) => {
              const state = s.decision === 'approved' ? 'ok' : ['declined', 'suspended'].includes(s.decision) ? 'bad' : s.id === next?.id ? 'cur' : 'todo';
              const dot = state === 'ok' ? 'border-ok bg-ok text-canvas' : state === 'bad' ? 'border-danger bg-danger/15 text-danger' : state === 'cur' ? 'border-warn bg-warn/15 text-warn' : 'border-border bg-surface text-muted';
              return (
                <li key={s.id} className="relative flex gap-3 pb-4 last:pb-0" title={s.remarks ?? ''}>
                  {i < arr.length - 1 && <span className={`absolute start-[11px] top-6 h-[calc(100%-20px)] w-0.5 ${state === 'ok' ? 'bg-ok' : 'bg-border'}`} />}
                  <span className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold ${dot}`}>{state === 'ok' ? '✓' : state === 'bad' ? '!' : i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[13px] ${state === 'cur' ? 'font-semibold' : ''}`}>{roleLabel(s.role_name)}</span>
                    <span className="block text-[11px] text-muted">{s.approver ? `${who(s.approver)} · ${fmtDateTime(s.decided_at)}` : state === 'cur' ? 'Sırada · karar bekleniyor' : 'Bekliyor'}</span>
                    {s.remarks && <span className="mt-1 block rounded-lg bg-surface-2 px-2 py-1 text-[12px]">“{s.remarks}”</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          {(mr.status === 'waiting') && next && (
            <form action={decide} className="mt-4 space-y-2 rounded-xl border border-warn/40 bg-warn/5 p-3"><p className="text-[12px] font-medium">Karar ver · {next ? roleLabel(next.role_name) : ""}</p>
              <input type="hidden" name="mr_id" value={mr.id} />
              <input name="remarks" placeholder="Not (ret/askıda zorunlu)" className="input" />
              <div className="flex flex-wrap gap-2">
                <button name="decision" value="approved" className="btn-gold">Onayla</button>
                <ConfirmButton name="decision" value="declined" title="Talep reddedilsin mi?" message="Talep, yazdığınız notla talep sahibine döner; yeniden onaya çıkması gerekir. Not alanı boşsa işlem yapılmaz." confirmLabel="Reddet">Reddet</ConfirmButton>
                <button name="decision" value="suspended" className="btn-ghost">Askıya al</button>
              </div>
            </form>
          )}
          {lastDone && lastDone.approver === user.id && lastDone.step > 0 && mr.status !== 'closed' && (
            <form action={revoke} className="mt-2"><input type="hidden" name="mr_id" value={mr.id} /><button className="text-[12px] text-muted hover:text-gold">Onayımı geri al</button></form>
          )}
          {(steps ?? []).length > 0 && mr.status !== 'closed' && (
            <form action={addApprover} className="mt-4 flex gap-1 border-t border-border pt-3"><input type="hidden" name="mr_id" value={mr.id} />
              <select name="role_name" className="input !py-1 text-[12px]">{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <button className="btn-ghost !px-2 !py-1 text-[12px]">+ Onaylayan</button></form>
          )}
          <form action={toggleBlock} className="mt-3 flex gap-1"><input type="hidden" name="id" value={mr.id} /><input type="hidden" name="on" value={mr.blocked ? '0' : '1'} />
            {!mr.blocked && <input name="block_note" placeholder="Blokaj notu" className="input !py-1 text-[12px]" />}
            <button className="btn-ghost !px-2 !py-1 text-[12px]">{mr.blocked ? 'Blokajı kaldır' : 'Bloke et'}</button></form>
        </section>
        <Reminders type="mr" id={mr.id} />
        </>}
      />
)}
    </div>
  );
}
