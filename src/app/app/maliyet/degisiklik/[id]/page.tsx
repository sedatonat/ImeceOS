import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Empty, Props, Section, StatusPill, Stepper, type Step, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { CE_TYPE_TR, COST_TYPES, ORIGIN_TR, SCOPE_TR, STATUS_TR } from '@/lib/finance';
import { CostNav, N0, Nz } from '../../nav';
import { createBchFromEvent, createCcoFromEvent, createPcoFromEvent, saveEventLine, updateChangeEvent } from '../../fin-actions';
import { saveNotice } from '../actions';
import DateField from '@/components/DateField';
import { Pill } from '@/components/ui';
import { noticeState } from '@/lib/schedule';

const CLAIM: [string, string][] = [['none', 'Hak talebi yok'], ['notified', 'Bildirildi'], ['submitted', 'Ayrıntılı talep verildi'], ['under_review', 'İncelemede'], ['agreed', 'Uzlaşıldı'], ['rejected', 'Reddedildi'], ['disputed', 'Uyuşmazlık']];

export default async function Olay({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const { data: e } = await supabase.from('fin_change_events').select('*, fin_change_event_lines(*, po(number, title))').eq('id', params.id).maybeSingle();
  if (!e) notFound();
  const [{ data: pcos }, { data: ccos }, { data: bchs }, { data: wps }, { data: pos }, { data: kont }] = await Promise.all([
    supabase.from('fin_prime_cos').select('id, number, title, status, fin_prime_co_lines(revenue_amount, cost_amount)').eq('event_id', e.id),
    supabase.from('fin_commitment_cos').select('id, number, title, status, po(number, title), fin_commitment_co_lines(amount)').eq('event_id', e.id),
    supabase.from('fin_budget_changes').select('id, number, title, status, fin_budget_change_lines(amount)').eq('event_id', e.id),
    supabase.from('wps_nodes').select('code, name').order('code'),
    supabase.from('po').select('id, number, title').eq('project_id', e.project_id).in('status', ['approved', 'closed']).order('number'),
    supabase.from('fin_prime_contracts').select('id, number, title').eq('project_id', e.project_id),
  ]);
  const lines = (e.fin_change_event_lines ?? []) as any[];
  const rc = lines.reduce((a, l) => a + Number(l.rom_cost), 0), rr = lines.reduce((a, l) => a + Number(l.rom_revenue), 0);
  const s = (xs: any[], k: string) => xs.reduce((a, x) => a + Number(x[k]), 0);
  const anyPco = (pcos ?? []).length > 0, anyCco = (ccos ?? []).length > 0;
  const pcoOk = (pcos ?? []).some((c) => c.status === 'approved'), ccoOk = (ccos ?? []).some((c) => c.status === 'approved');
  const steps: Step[] = [
    { label: 'Olay açıldı', state: 'done', sub: fmtDate(e.created_at) },
    { label: 'Kaba tahmin (ROM)', state: lines.length ? 'done' : 'current' },
    { label: e.scope === 'in' ? 'İşverene gitmez' : 'İşveren PCO', state: e.scope === 'in' ? 'skip' : pcoOk ? 'done' : anyPco ? 'current' : 'todo' },
    { label: 'Taşeron CCO / BCH', state: ccoOk || (bchs ?? []).some((b) => b.status === 'approved') ? 'done' : anyCco || (bchs ?? []).length ? 'current' : 'todo' },
    { label: e.status === 'void' ? 'İptal' : 'Kapandı', state: e.status === 'closed' ? 'done' : e.status === 'void' ? 'bad' : 'todo' },
  ];
  const back = `/app/maliyet/degisiklik?p=${e.project_id}`;
  return (
    <div>
      <PageHead title={e.title} back={{ href: back, label: 'Değişiklikler' }} kicker={e.number} status={<StatusMark s={e.status} label={STATUS_TR[e.status]} />} meta={<><span>{ORIGIN_TR[e.origin]}{e.origin_ref ? ` · ${e.origin_ref}` : ''}</span><span>{SCOPE_TR[e.scope]}</span><span>{CE_TYPE_TR[e.ce_type]}</span></>}>
        {e.status === 'open' && <form action={updateChangeEvent}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="closed" /><button className="btn-ghost">Olayı kapat</button></form>}
        {e.status === 'open' && <form action={updateChangeEvent}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="void" /><button className="btn-ghost">İptal et</button></form>}
        {e.status !== 'open' && <form action={updateChangeEvent}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="open" /><button className="btn-ghost">Yeniden aç</button></form>}
      </PageHead>
      <CostNav at="/app/maliyet/degisiklik" p={e.project_id} />
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={steps} /></div>
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <Section title="Satırlar · kaba tahmin (ROM)" sub="Her satır bir WPS'e ve isteğe bağlı bir sözleşmeye bağlanır" pad={false}>
            <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
            <div className="divide-y divide-border/60">
              {lines.map((l) => (
                <form key={l.id} action={saveEventLine} className="grid grid-cols-2 items-center gap-1.5 px-3 py-1.5 sm:grid-cols-[110px_90px_2fr_1.4fr_1fr_1fr_auto]">
                  <input type="hidden" name="id" value={l.id} /><input type="hidden" name="event_id" value={e.id} />
                  <input name="wps_code" defaultValue={l.wps_code} list="wps" className="input !py-1 font-mono text-[12px]" />
                  <select name="cost_type" defaultValue={l.cost_type ?? ''} className="input !py-1 text-[12px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select>
                  <input name="description" defaultValue={l.description ?? ''} className="input !py-1 text-[12px]" />
                  <select name="po_id" defaultValue={l.po_id ?? ''} className="input !py-1 text-[12px]"><option value="">— sözleşme yok —</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select>
                  <input name="rom_cost" defaultValue={l.rom_cost} className="input !py-1 text-end text-[12px]" title="ROM maliyet" />
                  <input name="rom_revenue" defaultValue={l.rom_revenue} className="input !py-1 text-end text-[12px]" title="ROM gelir" />
                  <span className="flex gap-1"><button className="btn-ghost !py-1 text-[12px]">Kaydet</button><button name="delete" value="1" className="text-[12px] text-danger">Sil</button></span>
                </form>))}
              <form action={saveEventLine} className="grid grid-cols-2 items-center gap-1.5 bg-surface-2/40 px-3 py-2 sm:grid-cols-[110px_90px_2fr_1.4fr_1fr_1fr_auto]">
                <input type="hidden" name="event_id" value={e.id} />
                <input name="wps_code" list="wps" placeholder="WPS *" className="input !py-1 font-mono text-[12px]" />
                <select name="cost_type" className="input !py-1 text-[12px]"><option value="">Tür</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select>
                <input name="description" placeholder="Açıklama" className="input !py-1 text-[12px]" />
                <select name="po_id" className="input !py-1 text-[12px]"><option value="">— sözleşme yok —</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select>
                <input name="rom_cost" placeholder="ROM maliyet" className="input !py-1 text-end text-[12px]" /><input name="rom_revenue" placeholder="ROM gelir" className="input !py-1 text-end text-[12px]" />
                <button className="btn-gold !py-1 text-[12px]">Ekle</button>
              </form>
            </div>
            <div className="flex justify-end gap-6 px-4 py-2 text-[13px]"><span>ROM maliyet <b className="tabular-nums">{N0(rc)}</b></span><span>ROM gelir <b className="tabular-nums">{N0(rr)}</b></span>{e.scope === 'out' && <span>Marj <b className={`tabular-nums ${rr - rc < 0 ? 'text-danger' : 'text-ok'}`}>{N0(rr - rc)}</b></span>}</div>
          </Section>

          <div className="grid gap-5 lg:grid-cols-3">
            <Section title="İşveren tarafı (PCO)" sub="Gelir + bütçe">
              {(pcos ?? []).map((c) => <Link key={c.id} href={`/app/maliyet/sozlesmeler?p=${e.project_id}&co=${c.id}`} className="mb-2 flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] hover:border-layer/60"><span className="code text-gold">{c.number}</span><span className="flex-1 truncate">{N0(s(c.fin_prime_co_lines ?? [], 'revenue_amount'))}</span><StatusPill s={c.status} label={STATUS_TR[c.status]} /></Link>)}
              {e.scope === 'in' ? <p className="text-[12px] text-muted">Kapsam içi olay işverene fiyatlanmaz.</p> : (kont ?? []).length ? (
                <form action={createPcoFromEvent} className="mt-2 flex gap-2"><input type="hidden" name="event_id" value={e.id} /><select name="contract_id" className="input !py-1.5 text-[12px]">{(kont ?? []).map((k) => <option key={k.id} value={k.id}>{k.number} · {k.title}</option>)}</select><button className="btn-gold !py-1.5 text-[12px]">PCO oluştur</button></form>
              ) : <p className="text-[12px] text-muted">Önce <a href={`/app/maliyet/sozlesmeler?p=${e.project_id}`} className="text-gold underline">işveren sözleşmesi</a> tanımlayın.</p>}
            </Section>
            <Section title="Taşeron / tedarikçi (CCO)" sub="Taahhüde eklenir">
              {(ccos ?? []).map((c: any) => <Link key={c.id} href={`/app/maliyet/sozlesmeler?p=${e.project_id}&sekme=taahhut&cco=${c.id}`} className="mb-2 flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] hover:border-layer/60"><span className="code text-gold">{c.number}</span><span className="flex-1 truncate">{c.po?.number} · {N0(s(c.fin_commitment_co_lines ?? [], 'amount'))}</span><StatusPill s={c.status} label={STATUS_TR[c.status]} /></Link>)}
              {(pos ?? []).length ? <form action={createCcoFromEvent} className="mt-2 flex gap-2"><input type="hidden" name="event_id" value={e.id} /><select name="po_id" defaultValue={lines.find((l) => l.po_id)?.po_id ?? ''} className="input !py-1.5 text-[12px]"><option value="">Sözleşme seç</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select><button className="btn-gold !py-1.5 text-[12px]">CCO oluştur</button></form> : <p className="text-[12px] text-muted">Projede onaylı sözleşme yok.</p>}
            </Section>
            <Section title="Bütçe (BCH)" sub="Yedek akçeden ya da kapsam">
              {(bchs ?? []).map((b) => <Link key={b.id} href={`/app/maliyet/butce?p=${e.project_id}&sekme=degisiklik`} className="mb-2 flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] hover:border-layer/60"><span className="code text-gold">{b.number}</span><span className="flex-1 truncate">{Nz(s((b.fin_budget_change_lines ?? []).filter((x: any) => Number(x.amount) > 0), 'amount'))}</span><StatusPill s={b.status} label={STATUS_TR[b.status]} /></Link>)}
              <form action={createBchFromEvent} className="mt-2"><input type="hidden" name="event_id" value={e.id} /><button className="btn-ghost !py-1.5 text-[12px]">BCH oluştur</button></form>
            </Section>
          </div>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          {(() => {
            const today = new Date().toISOString().slice(0, 10);
            const n = noticeState(e.aware_date, e.notice_days, e.notice_date, today);
            const red = e.status === 'open' && (n.state === 'late' || n.state === 'soon');
            return (
              <div className={`card p-4 ${red ? 'border-2 border-danger' : ''}`}>
                <div className="mb-3 flex items-center justify-between gap-2"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Bildirim ve süre (FIDIC 20.2)</p>
                  {n.state === 'late' ? <Pill tone="danger">{-n.left!} gün geçti</Pill> : n.state === 'soon' ? <Pill tone="danger">{n.left} gün kaldı</Pill> : n.state === 'given' ? <Pill tone="ok">süresinde bildirildi</Pill> : n.state === 'given_late' ? <Pill tone="warn">geç bildirildi</Pill> : n.state === 'ok' ? <Pill tone="muted">{n.left} gün var</Pill> : null}</div>
                {n.due && <p className={`mb-2 text-[13px] ${red ? 'font-semibold text-danger' : ''}`}>Son bildirim tarihi: {fmtDate(n.due)}</p>}
                <form action={saveNotice} className="grid grid-cols-2 gap-2">
                  <input type="hidden" name="id" value={e.id} />
                  <label className="text-[12px] text-muted">Farkına varma<DateField name="aware_date" defaultValue={e.aware_date ?? ''} className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">Bildirim süresi (gün)<input name="notice_days" defaultValue={e.notice_days ?? 28} inputMode="numeric" className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">Bildirim tarihi<DateField name="notice_date" defaultValue={e.notice_date ?? ''} className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">Hak talebi<select name="claim_status" defaultValue={e.claim_status ?? 'none'} className="input mt-1">{CLAIM.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                  <label className="text-[12px] text-muted">Süre uzatımı talebi (gün)<input name="eot_days" defaultValue={e.eot_days ?? ''} inputMode="numeric" className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">Verilen süre (gün)<input name="eot_granted_days" defaultValue={e.eot_granted_days ?? ''} inputMode="numeric" className="input mt-1" /></label>
                  <button className="btn-ghost col-span-2">Kaydet</button>
                </form>
                <p className="mt-2 text-[11px] text-muted">Yüklenici, olayın farkına vardığı günden itibaren 28 gün içinde bildirmezse süre ve ek ödeme hakkını kaybedebilir. Süre sözleşmeye göre değiştirilebilir.</p>
              </div>);
          })()}
          <Props title="Olay" rows={[['No', <span key="n" className="code">{e.number}</span>], ['Kaynak', ORIGIN_TR[e.origin]], ['Referans', e.origin_ref ?? '—'], ['Kapsam', SCOPE_TR[e.scope]], ['Tip', CE_TYPE_TR[e.ce_type]], ['Açılış', fmtDate(e.created_at)], ['Açıklama', e.description ?? '—']]} />
          <div className="card p-4">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Düzenle</p>
            <form action={updateChangeEvent} className="grid gap-2">
              <input type="hidden" name="id" value={e.id} />
              <input name="title" defaultValue={e.title} className="input" />
              <select name="scope" defaultValue={e.scope} className="input">{Object.entries(SCOPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <select name="ce_type" defaultValue={e.ce_type} className="input">{Object.entries(CE_TYPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name="origin_ref" defaultValue={e.origin_ref ?? ''} placeholder="Referans" className="input" />
              <textarea name="description" defaultValue={e.description ?? ''} rows={3} className="input" />
              <button className="btn-ghost">Kaydet</button>
            </form>
          </div>
          {!lines.length && <div className="card"><Empty compact title="Satır yok" text="WPS ve kaba tahmin satırı ekleyin." /></div>}
        </aside>
      </div>
    </div>
  );
}
