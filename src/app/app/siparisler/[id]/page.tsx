import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import DocExtras, { PO_TABS } from '@/components/DocExtras';
import Status from '@/components/Status';
import { ApprovalTrail, Bar, DetailLayout, Pill, Props, Section, Stepper, type Step } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { roleLabel } from '@/lib/approval';
import ApprovalSummary from '@/components/ApprovalSummary';
import { PO_TYPE, MAT_TYPE, BIDDING, SOLE_REASONS } from '@/lib/grids';
import { addPoLine, removePoLine, addPayment, removePayment, setPoStatus, issuePo, decidePo, revokePo, updatePoHeader, savePackItem, splitPackItem } from '../actions';
import Reminders from '@/components/Reminders';
import ConfirmButton from '@/components/ConfirmButton';
import { withOk } from '@/lib/fail';
import { numberInput } from '@/lib/number';

// Sipariş eylemleri siparisler/actions.ts'te; burada ortak başarı bandı için sarılır (src/lib/fail.ts · withOk).
const PO_ST: Record<string, string> = { draft: 'Sipariş düzenleme için taslağa alındı.', closed: 'Sipariş kapatıldı.', waiting: 'Sipariş onaya gönderildi.', approved: 'Sipariş onaylandı.' };
const DEC: Record<string, string> = { approved: 'Onayınız kaydedildi.', declined: 'Sipariş reddedildi; hazırlayana döndü.', suspended: 'Sipariş askıya alındı.' };
async function issueOk(f: FormData) { 'use server'; await withOk(() => issuePo(f), 'Sipariş onaya gönderildi.'); }
async function statusOk(f: FormData) { 'use server'; await withOk(() => setPoStatus(f), PO_ST[String(f.get('status'))] ?? 'Durum değişti.'); }
async function decideOk(f: FormData) { 'use server'; await withOk(() => decidePo(f), DEC[String(f.get('decision'))] ?? 'Karar kaydedildi.'); }
async function headerOk(f: FormData) { 'use server'; await withOk(() => updatePoHeader(f), 'Sipariş bilgileri kaydedildi.'); }
async function payOk(f: FormData) { 'use server'; await withOk(() => addPayment(f), 'Ödeme planına eklendi.'); }
async function unpayOk(f: FormData) { 'use server'; await withOk(() => removePayment(f), 'Ödeme satırı silindi.'); }
async function addLineOk(f: FormData) { 'use server'; await withOk(() => addPoLine(f), 'Kalem eklendi.'); }
async function delLineOk(f: FormData) { 'use server'; await withOk(() => removePoLine(f), 'Kalem kaldırıldı.'); }

const DOT: Record<string, string> = { approved: 'bg-ok', declined: 'bg-danger', suspended: 'bg-danger' };

export default async function PoDetail({ params, searchParams }: { params: { id: string }; searchParams: Record<string, string | undefined> }) {
  const { supabase, user } = await requireActive();
  const { data: po } = await supabase.from('po').select('*, vendors(name), projects(job_no, name)').eq('id', params.id).maybeSingle();
  if (!po) notFound();
  const tab = searchParams.sekme ?? 'ana';
  const [{ data: lines }, { data: plan }, { data: steps }, { data: people }, { data: vendors }, { data: blios }, { data: packs }, { data: blanket }] = await Promise.all([
    supabase.from('po_lines_r').select('*, mr_lines(mr_id, mr(number))').eq('po_id', po.id).order('item_no'),
    supabase.from('po_payment_plan').select('*').eq('po_id', po.id).order('due_date'),
    supabase.from('po_approvals').select('*').eq('po_id', po.id).order('step'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').eq('status', 'active').order('name'),
    supabase.from('budget_items').select('code, name').order('code'),
    tab === 'paket' ? supabase.from('po_pack_items').select('*').eq('po_id', po.id).order('item_no') : Promise.resolve({ data: null }),
    po.blanket_id ? supabase.from('po').select('id, number').eq('id', po.blanket_id).single() : Promise.resolve({ data: null }),
  ]);
  const { data: rcv } = await supabase.from('v_po_lines').select('qty, received_qty').eq('po_id', po.id).eq('deleted', false);
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const live = (lines ?? []).filter((l) => !l.deleted);
  const net = live.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price), 0);
  const gross = live.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price) * (1 + Number(l.vat_pct) / 100), 0);
  const planned = (plan ?? []).reduce((s, p) => s + Number(p.amount), 0);
  const editable = po.status === 'draft';
  const next = (steps ?? []).find((s) => s.decision === 'waiting' || s.decision === 'suspended');
  const lastDone = [...(steps ?? [])].reverse().find((s) => s.decision !== 'waiting');
  const S = ({ s, label, cls = 'btn-ghost' }: { s: string; label: string; cls?: string }) => (
    <form action={statusOk}><input type="hidden" name="id" value={po.id} /><input type="hidden" name="status" value={s} /><button className={cls}>{label}</button></form>
  );
  // Yaşam döngüsü (U-09): taslak → onay → onaylı → teslim → kapalı
  const qAll = (rcv ?? []).reduce((a, l: any) => a + Number(l.qty ?? 0), 0), qIn = (rcv ?? []).reduce((a, l: any) => a + Math.min(Number(l.received_qty ?? 0), Number(l.qty ?? 0)), 0);
  const inPct = qAll ? Math.round((qIn / qAll) * 100) : 0;
  const nOk = (steps ?? []).filter((x) => x.decision === 'approved').length, nSt = (steps ?? []).length;
  const st = po.status as string;
  const life: Step[] = [
    { label: 'Taslak', sub: fmtDate(po.created_at), state: st === 'draft' ? 'current' : 'done' },
    { label: 'Onay', sub: nSt ? `${nOk}/${nSt} onay` : undefined, state: st === 'declined' ? 'bad' : st === 'waiting' ? 'current' : st === 'draft' ? 'todo' : 'done' },
    { label: 'Onaylı · tedarikçide', sub: next ? `sırada: ${roleLabel(next.role_name)}` : undefined, state: ['approved', 'closed'].includes(st) ? (inPct > 0 || st === 'closed' ? 'done' : 'current') : 'todo' },
    { label: 'Ambara giriş', sub: qAll ? `%${inPct} teslim` : undefined, state: inPct >= 100 ? 'done' : inPct > 0 ? 'current' : 'todo' },
    { label: 'Kapalı', state: st === 'closed' ? 'done' : 'todo' },
  ];
  const tabs: [string, string][] = [...PO_TABS.slice(0, 1), ['odul', po.blanket_id ? 'Çerçeveden kalem' : 'MR\'dan kalem (ödül)'], ['paket', 'Paket listesi'], ['takip', 'Takip / VDR'], ...PO_TABS.slice(1)];
  return (
    <div>
      <PageHead title={po.title} back={{ href: '/app/siparisler', label: 'Siparişler' }} status={<Status s={po.status} mark />}
        cells={[['Sipariş', <span key="n" className="code">{po.number}</span>], ['Proje', (po as any).projects?.job_no], ['Tedarikçi', po.vendors?.name ?? '—'], ['Rev', po.rev], ['Net', <span key="t" className="num">{fmtNum(net)} {po.currency ?? ''}</span>]]}
        meta={<><span className="code text-ink">{po.number} · Rev {po.rev}</span><span>{PO_TYPE.find(([k]) => k === po.po_type)?.[1] ?? po.po_type}</span><span className="font-medium text-ink">{po.vendors?.name ?? 'Tedarikçi seçilmedi'}</span><span>{(po as any).projects?.job_no}</span><span className="tabular-nums">Net {fmtNum(net)} {po.currency ?? ''}</span></>}>
        {editable && <form action={issueOk}><input type="hidden" name="id" value={po.id} /><button className="btn-gold">Onaya gönder</button></form>}
        {po.status === 'waiting' && <S s="draft" label="Düzenleme için geri al" />}
        {po.status === 'approved' && <S s="draft" label="Revize et" />}
        <a href={`/api/yazdir/po/${po.id}`} target="_blank" className="btn-ghost">Yazdır</a>
        <a href={`/api/satirlar/po/${po.id}`} className="btn-ghost">⤓ Excel</a>
        {po.status !== 'closed' && <form action={statusOk}><input type="hidden" name="id" value={po.id} /><input type="hidden" name="status" value="closed" /><ConfirmButton title="Sipariş kapatılsın mı?" message="Kapalı siparişe mal kabul, fatura ve revizyon yapılamaz. Kapatma geri alınmaz." confirmLabel="Siparişi kapat">Siparişi kapat</ConfirmButton></form>}
      </PageHead>
      {po.blanket_id && blanket && <p className="mx-4 mt-4 rounded-lg border border-gold/40 sm:mx-6 bg-gold/10 px-3 py-2 text-sm">Bu bir çekiş (release) siparişidir · <Link href={`/app/siparisler/${blanket.id}`} className="text-gold underline">Çerçeve siparişi gör: {blanket.number}</Link></p>}
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={life} /></div>
      <Tabs base={`/app/siparisler/${po.id}`} tabs={tabs} cur={tab} />

      {tab === 'odul' && <AwardHint id={po.id} />}
      {tab === 'paket' && (
        <section className="card m-4 overflow-x-auto p-4 sm:m-6">
          <p className="kicker">Paket listesi (PO paket kalemleri)</p>
          <p className="mt-1 text-[12px] text-muted">Her PO kalemi için otomatik açılır; sevkiyat paketlerine bunlar konur. Ağırlık katsayısı, sefer ve sevkiyat maliyetini kalemlere dağıtmakta kullanılır. Böl: parça miktarlarını "10; 15" gibi yazın.</p>
          <table className="tbl mt-2"><thead><tr><th>#</th><th>Tanım</th><th className="text-end">Miktar</th><th>Ağırlık kats.</th><th>Net kg</th><th>Brüt kg</th><th>Not</th><th /><th>Böl</th></tr></thead>
            <tbody>{(packs ?? []).map((k: any) => (
              <tr key={k.id}>
                <td className="font-mono">{fmtNum(k.item_no)}</td>
                <td><input form={'pk' + k.id} name="description" defaultValue={k.description} className="input !py-1" /></td>
                <td className="text-end">{fmtNum(k.qty, 3)} {k.unit}</td>
                <td><input form={'pk' + k.id} name="weight_coef" defaultValue={k.weight_coef} className="input !w-20 !py-1" /></td>
                <td><input form={'pk' + k.id} name="net_weight" defaultValue={k.net_weight ?? ''} className="input !w-20 !py-1" /></td>
                <td><input form={'pk' + k.id} name="gross_weight" defaultValue={k.gross_weight ?? ''} className="input !w-20 !py-1" /></td>
                <td><input form={'pk' + k.id} name="notes" defaultValue={k.notes ?? ''} className="input !py-1" /></td>
                <td><form id={'pk' + k.id} action={savePackItem}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="po_id" value={po.id} /><button className="text-[12px] text-gold">Kaydet</button></form></td>
                <td><form action={splitPackItem} className="flex gap-1"><input type="hidden" name="id" value={k.id} /><input type="hidden" name="po_id" value={po.id} /><input name="parts" placeholder="10; 15" className="input !w-20 !py-1" /><button className="text-[12px] text-gold">Böl</button></form></td>
              </tr>))}</tbody></table>
        </section>
      )}
      {tab === 'takip' && <DocExtras supabase={supabase} t="po" doc={po} tab="takip" sp={searchParams} />}
      {!['ana', 'odul', 'paket', 'takip'].includes(tab) && <DocExtras supabase={supabase} t="po" doc={po} tab={tab} sp={searchParams} />}

      {tab === 'ana' && (
      <DetailLayout
        main={<>
        <section className="card p-4">
          <div className="flex items-center gap-2"><p className="flex-1 text-[14px] font-semibold">Kalemler <span className="ms-1 text-[12px] font-normal text-muted">{live.length}</span></p>{editable && <Link href={`?sekme=odul`} className="btn-gold !py-1">{po.blanket_id ? '+ Çerçeveden kalem' : '+ MR\'dan kalem (ödül)'}</Link>}</div>
          <div className="-mx-4 mt-2 overflow-x-auto"><table className="tbl min-w-full">
            <thead><tr><th>#</th><th>Tanım</th><th>Tip</th><th className="text-end">Miktar</th><th className="text-end">Birim fiyat</th><th className="text-end">KDV</th><th className="text-end">Tutar</th><th>Maliyet / WPS</th><th>MR</th><th>ROS</th><th /></tr></thead>
            <tbody>{(lines ?? []).map((l: any) => (
              <tr key={l.id} className={l.deleted ? 'text-muted line-through' : ''}>
                <td className="font-mono">{fmtNum(l.item_no)}</td><td className="min-w-[220px]">{l.description}<span className="block text-[11px] text-muted">{[l.tag_no, l.stock_code, l.manufacturer].filter(Boolean).join(' · ')}</span></td>
                <td className="text-[11px]">{MAT_TYPE.find(([k]) => k === l.material_type)?.[1] ?? ''}</td>
                <td className="num">{fmtNum(l.qty, 3)} <span className="text-muted">{l.unit}</span></td><td className="num">{fmtNum(l.unit_price, 4)}</td><td className="num">%{fmtNum(l.vat_pct)}</td>
                <td className="num font-medium">{fmtNum(Number(l.qty) * Number(l.unit_price))}</td><td className="font-mono text-[11px] text-muted">{l.cost_code ?? '—'} / {l.wps_code ?? '—'}</td>
                <td className="font-mono text-[11px]">{l.mr_lines?.mr?.number ? <Link href={`/app/talepler/${l.mr_lines.mr_id}`} className="text-gold">{l.mr_lines.mr.number}</Link> : '—'}</td><td>{fmtDate(l.ros_date)}</td>
                <td>{editable && !l.deleted && <form action={delLineOk}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="po_id" value={po.id} /><ConfirmButton className="text-[12px] text-danger" title={`Kalem ${fmtNum(l.item_no)} kaldırılsın mı?`} message={<>“{l.description}” siparişten çıkarılır; geçmişte üstü çizili görünür.</>} confirmLabel="Kalemi kaldır">Kaldır</ConfirmButton></form>}</td>
              </tr>))}
              {!live.length && <tr><td colSpan={11} className="py-10 text-center text-muted">Henüz kalem yok. {editable && 'MR kalemlerinden ödül vererek ya da çerçeveden çekerek ekleyin.'}</td></tr>}</tbody>
          </table></div>
          <div className="mt-3 flex flex-wrap justify-end gap-x-6 gap-y-1 text-[13px]"><span className="text-muted">Net <b className="text-ink tabular-nums">{fmtNum(net)}</b></span><span className="text-muted">KDV dahil <b className="text-ink tabular-nums">{fmtNum(gross)}</b> {po.currency}</span></div>
          {editable && !po.blanket_id && (
            <details className="mt-3"><summary className="cursor-pointer text-[12px] text-muted">MR'sız serbest kalem ekle (yalnız istisnai)</summary>
              <form action={addLineOk} data-reset className="mt-2 grid gap-2 sm:grid-cols-8"><input type="hidden" name="po_id" value={po.id} />
                <input name="description" required placeholder="Tanım" className="input sm:col-span-3" /><input name="stock_code" placeholder="Stok kodu (birim buradan)" className="input font-mono" /><input name="qty" required placeholder="Miktar" className="input" /><input name="unit" defaultValue="EA" className="input" /><input name="unit_price" placeholder="Fiyat" className="input" /><input name="vat_pct" defaultValue="20" className="input" /><button className="btn-ghost">+</button></form></details>
          )}
        </section>
        <Section title="Sipariş bilgileri" sub={editable ? 'Taslakta düzenlenebilir' : 'Değişiklik için revize edin'}>
        <form action={headerOk} className="grid gap-4 text-sm sm:grid-cols-3">
          <input type="hidden" name="id" value={po.id} />
          <div className="rounded-lg border border-border/60 p-3">
            <p className="kicker">PO no</p>
            <div className="mt-2 grid grid-cols-5 gap-1 text-center text-[11px]">{[['Job', po.job_no], ['Div', po.division], ['Tip', po.po_type], ['Emtia', po.commodity], ['Sıra', po.seq ? String(po.seq).padStart(5, '0') : '—']].map(([l, v]) => <div key={l}><p className="text-muted">{l}</p><p className="rounded bg-surface-2 py-1 font-mono">{v}</p></div>)}</div>
            <p className="mt-2 text-[11px] text-muted">{po.is_blanket ? 'Çerçeve sipariş' : po.blanket_id ? 'Çekiş' : 'Standart'} · Rev {po.rev}</p>
            <p className="kicker mt-3">Tutarlar</p>
            <p>Net {fmtNum(net)} · KDV dahil {fmtNum(gross)} {po.currency}</p>
            <p className={Math.abs(gross - planned) > 0.01 ? 'text-warn' : 'text-ok'}>Ödeme planı {fmtNum(planned)} {Math.abs(gross - planned) > 0.01 ? '· eşit değil' : '· eşit'}</p>
          </div>
          <div className="space-y-2">
            <p className="kicker">Açıklamalar</p>
            <input name="title" defaultValue={po.title} disabled={!editable} className="input" />
            <textarea name="remarks" defaultValue={po.remarks ?? ''} rows={3} placeholder="Açıklama / özel şartlar" disabled={!editable} className="input" />
            <div className="grid grid-cols-2 gap-2"><input name="delivery_place" defaultValue={po.delivery_place ?? ''} placeholder="Teslim yeri" disabled={!editable} className="input" /><DateField name="delivery_date" defaultValue={po.delivery_date ?? ''} disabled={!editable} className="input" /></div>
            <div className="grid grid-cols-2 gap-2"><label className="text-[11px] text-muted">Avans %<input name="advance_pct" defaultValue={po.advance_pct} disabled={!editable} className="input" /></label><label className="text-[11px] text-muted">Teminat kesintisi %<input name="retention_pct" defaultValue={po.retention_pct} disabled={!editable} className="input" /></label></div>
          </div>
          <div className="space-y-2">
            <p className="kicker">PO detayları</p>
            <p className="text-[12px]">Originator: {who(po.originator ?? po.created_by)}</p>
            <select name="vendor_id" defaultValue={po.vendor_id ?? ''} disabled={!editable} className="input"><option value="">Tedarikçi seçin</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <div className="grid grid-cols-2 gap-2"><select name="currency" defaultValue={po.currency} disabled={!editable} className="input"><option>TRY</option><option>USD</option><option>EUR</option></select><input name="incoterms" defaultValue={po.incoterms ?? ''} placeholder="Teslim şekli" disabled={!editable} className="input" /></div>
            <select name="budget_item" defaultValue={po.budget_item ?? ''} disabled={!editable} className="input"><option value="">B.L.I.O</option>{(blios ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {b.name}</option>)}</select>
            <select name="bidding_type" defaultValue={po.bidding_type ?? ''} disabled={!editable} className="input"><option value="">Alım yöntemi</option>{BIDDING.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input name="sole_reason" list="sole-reasons" defaultValue={po.sole_reason ?? ''} placeholder="Tek kaynak / saha girişimi gerekçesi" disabled={!editable} className="input" /><datalist id="sole-reasons">{SOLE_REASONS.map((r) => <option key={r} value={r} />)}</datalist>
            <select name="print_template" defaultValue={po.print_template ?? 'standard'} disabled={!editable} className="input"><option value="standard">Çıktı: standart</option><option value="service">Çıktı: hizmet siparişi</option><option value="subcontract">Çıktı: taşeron sözleşmesi</option><option value="en">Çıktı: İngilizce</option></select>
          </div>
          {editable && <div className="flex justify-end border-t border-border pt-3 sm:col-span-3"><button className="btn-gold">PO'yu kaydet</button></div>}
        </form>
        </Section>
        </>}
        rail={<>
        <Props title="Özet" rows={[
          ['Tedarikçi', po.vendors?.name ? <Link key="v" href={`/app/tedarikciler/${po.vendor_id}`} className="text-gold hover:underline">{po.vendors.name}</Link> : <span className="text-warn">Seçilmedi</span>],
          ['Proje', (po as any).projects ? `${(po as any).projects.job_no} · ${(po as any).projects.name}` : '—'],
          ['Tip', PO_TYPE.find(([k]) => k === po.po_type)?.[1] ?? po.po_type],
          ['Yapı', po.is_blanket ? 'Çerçeve sipariş' : po.blanket_id ? 'Çekiş (release)' : 'Standart'],
          ['Alım yöntemi', BIDDING.find(([k]) => k === po.bidding_type)?.[1] ?? '—'],
          ['Net', <span key="n" className="tabular-nums">{fmtNum(net)} {po.currency}</span>],
          ['KDV dahil', <span key="g" className="font-semibold tabular-nums">{fmtNum(gross)} {po.currency}</span>],
          ['Teslim', [po.delivery_place, fmtDate(po.delivery_date)].filter((x) => x && x !== '—').join(' · ') || '—'],
          ['Ambara giriş', qAll ? <span key="r" className="flex items-center gap-2"><Bar value={inPct} tone={inPct >= 100 ? 'ok' : 'gold'} /><span className="text-[12px] tabular-nums">%{inPct}</span></span> : '—'],
          ['Hazırlayan', who(po.originator ?? po.created_by)],
        ]} />
        <section className="card p-4">
          <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">Onay zinciri</p>{nSt > 0 && <span className="text-[12px] text-muted">{nOk}/{nSt}</span>}</div>
          {(po.status === 'waiting' || po.status === 'draft') && <ApprovalSummary supabase={supabase} po={{ ...po, job_no: po.projects?.job_no ?? po.job_no }} gross={gross} />}
          {!(steps ?? []).length && <p className="mt-2 text-sm text-muted">Onaya çıkmadı. Şart: en az bir kalem ve ödeme planı = KDV dahil toplam. Zincir onay matrisinden tutara göre kurulur.</p>}
          <ApprovalTrail steps={(steps ?? []).map((s) => ({ id: s.id, role: roleLabel(s.role_name), state: s.decision === 'approved' ? 'ok' : ['declined', 'suspended'].includes(s.decision) ? 'bad' : s.id === next?.id ? 'cur' : 'todo', who: s.approver ? `${who(s.approver)} · ${fmtDateTime(s.decided_at)}` : undefined, note: s.remarks }))} />
          {po.status === 'waiting' && next && (
            <form action={decideOk} className="mt-4 space-y-2 rounded-xl border border-warn/40 bg-warn/5 p-3"><p className="text-[12px] font-medium">Karar ver · {next ? roleLabel(next.role_name) : ""}</p><input type="hidden" name="po_id" value={po.id} /><input name="remarks" placeholder="Not (ret/askıda zorunlu)" className="input" />
              <div className="flex gap-2"><button name="decision" value="approved" className="btn-gold">Onayla</button><ConfirmButton name="decision" value="declined" title="Sipariş reddedilsin mi?" message="Sipariş, yazdığınız notla hazırlayana döner. Not alanı boşsa işlem yapılmaz." confirmLabel="Reddet">Reddet</ConfirmButton><button name="decision" value="suspended" className="btn-ghost">Askı</button></div></form>
          )}
          {lastDone && lastDone.approver === user.id && lastDone.step > 0 && <form action={revokePo} className="mt-2"><input type="hidden" name="po_id" value={po.id} /><button className="text-[12px] text-muted hover:text-gold">Onayımı geri al</button></form>}
        </section>
        <section className="card p-4">
          <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">Ödeme planı</p><Pill tone={Math.abs(gross - planned) > 0.01 ? 'warn' : 'ok'}>{Math.abs(gross - planned) > 0.01 ? `${fmtNum(gross - planned)} eksik` : 'KDV dahil toplama eşit'}</Pill></div>
          <div className="mt-2"><Bar value={planned} max={Math.max(gross, planned, 1)} tone={Math.abs(gross - planned) > 0.01 ? 'warn' : 'ok'} /></div>
          <ul className="mt-2 divide-y divide-border/60 text-sm">{(plan ?? []).map((p) => <li key={p.id} className="flex items-center gap-2 py-1.5"><span className="flex-1">{p.description}<span className="block text-[11px] text-muted">{p.pay_type ?? '—'} · {fmtDate(p.due_date)}</span></span><span>{fmtNum(p.amount)}</span>{editable && <form action={unpayOk}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="po_id" value={po.id} /><ConfirmButton className="rounded px-1 text-[12px] text-danger" title="Ödeme satırı silinsin mi?" message={<>“{p.description}” · {fmtNum(p.amount)} ödeme planından çıkarılır.</>} confirmLabel="Sil"><span aria-hidden>×</span><span className="sr-only">Ödeme satırını sil</span></ConfirmButton></form>}</li>)}</ul>
          {editable && (
            <form action={payOk} data-reset className="mt-2 grid gap-2"><input type="hidden" name="po_id" value={po.id} />
              {/* Varsayılan: plan boşsa tek satır "Tam ödeme", değilse "Bakiye"; tutar kalan (KDV dahil toplam − plan). */}
              <input name="description" required defaultValue={gross - planned > 0.01 ? (planned > 0 ? 'Bakiye' : 'Tam ödeme') : ''} placeholder="ör. Avans %30" aria-label="Ödeme açıklaması" className="input" />
              <div className="grid grid-cols-2 gap-2"><select name="pay_type" aria-label="Ödeme türü" className="input"><option>Havale</option><option>Akreditif</option><option>Vesaik mukabili</option><option>Çek</option><option>Hakediş</option></select><input name="amount" required inputMode="decimal" defaultValue={gross - planned > 0.01 ? numberInput(Math.round((gross - planned) * 100) / 100) : ''} placeholder={`Kalan ${fmtNum(gross - planned)}`} aria-label="Tutar" className="input" /></div>
              <DateField name="due_date" className="input" /><button className="btn-ghost">+ Ödeme</button></form>
          )}
        </section>
        <Reminders type="po" id={po.id} />
        </>}
      />
)}
    </div>
  );
}

function AwardHint({ id }: { id: string }) {
  return <div className="p-4 sm:p-6"><Link href={`/app/siparisler/${id}/odul`} className="btn-gold">Kalem seçim ekranını aç →</Link></div>;
}
