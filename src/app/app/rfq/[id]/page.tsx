import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import { Bar, Pill, Ring, StatusPill, Stepper, type Step, StatusMark } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { RFQ_TYPE, RFQ_STATUS } from '@/lib/grids';
import { updateRfq, inviteMany, setBidderPassive, addRfqLine, saveQuotes, saveTech, saveAwards, createPoFromAward, addMessage, cancelRfq, setRfqStatus, setRfqRules, addRfqMember, removeRfqMember } from '../actions';

const CANCEL: [string, string][] = [['BA', 'Çerçeve anlaşmadan karşılandı'], ['DUP', 'Mükerrer'], ['SCOPE', 'Kapsam değişti / ihtiyaç kalktı'], ['NOBID', 'Yeterli teklif gelmedi'], ['BUDGET', 'Bütçe aşımı'], ['OTHER', 'Diğer']];
const TECH: [string, string][] = [['pending', 'Bekliyor'], ['accepted', 'Uygun'], ['conditional', 'Şartlı uygun'], ['rejected', 'Uygun değil']];

export default async function RfqDetail({ params, searchParams }: { params: { id: string }; searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  const { data: r } = await supabase.from('rfq_r').select('*, mr(id, number, title)').eq('id', params.id).maybeSingle();
  if (!r) notFound();
  const tab = searchParams.sekme ?? 'ana';
  const [{ data: bidders }, { data: lines }, { data: quotes }, { data: awards }, { data: msgs }, { data: people }, { data: cats }] = await Promise.all([
    supabase.from('rfq_vendors_r').select('*, vendors(id, name, status, category_codes, email)').eq('rfq_id', r.id),
    supabase.from('rfq_lines').select('*').eq('rfq_id', r.id).order('item_no'),
    supabase.from('rfq_quotes').select('*').eq('rfq_id', r.id),
    supabase.from('rfq_awards').select('*'),
    supabase.from('rfq_messages').select('*').eq('rfq_id', r.id).order('created_at'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('category_codes').select('code, name').order('code'),
  ]);
  const { data: members } = await supabase.from('rfq_members').select('*').eq('rfq_id', r.id);
  const ROLES: [string, string][] = [['originator', 'Ek RFQ sahibi'], ['tech_admin', 'Teknik değerlendirici'], ['viewer', 'İzleyici (bid tab görür)']];
  const lineIds = new Set((lines ?? []).map((l) => l.id));
  const aw = (awards ?? []).filter((a) => lineIds.has(a.rfq_line_id));
  const B = bidders ?? [];
  const active = B.filter((b) => b.status !== 'declined');
  const quoted = active.filter((b) => b.status === 'quoted');
  const evaluated = quoted.filter((b) => b.tech_result && b.tech_result !== 'pending');
  const maxRound = Math.max(1, ...(quotes ?? []).map((q) => q.round));
  const latest = (lid: string, vid: string) => (quotes ?? []).filter((q) => q.rfq_line_id === lid && q.vendor_id === vid).sort((a, b) => b.round - a.round)[0];
  const competition = r.rfq_type === 'sole_source' || r.rfq_type === 'client_nominated' ? 0 : Math.min(quoted.length, 3) / 3;
  const completeness = quoted.length ? evaluated.length / quoted.length : 0;
  const score = Math.round(100 * (0.6 * competition + 0.4 * completeness));
  const vendorTotal = (vid: string) => (lines ?? []).reduce((a, l) => a + Number(latest(l.id, vid)?.unit_price ?? 0) * Number(l.qty), 0);
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const open = r.status === 'open';
  const dLeft = r.due_date ? Math.ceil((new Date(r.due_date).getTime() - Date.now()) / 864e5) : null;
  const awarded = aw.length > 0;
  const life: Step[] = [
    { label: 'Kalemler', sub: `${lines?.length ?? 0} kalem`, state: (lines?.length ?? 0) > 0 ? 'done' : 'current' },
    { label: 'Davet', sub: `${active.length} teklifçi`, state: active.length >= 3 ? 'done' : active.length ? 'current' : 'todo' },
    { label: 'Teklif toplama', sub: `${quoted.length}/${active.length} teklif`, state: r.status === 'cancelled' ? 'bad' : quoted.length && quoted.length >= active.length ? 'done' : quoted.length ? 'current' : 'todo' },
    { label: 'Teknik değ.', sub: quoted.length ? `${evaluated.length}/${quoted.length}` : undefined, state: quoted.length && evaluated.length >= quoted.length ? 'done' : evaluated.length ? 'current' : 'todo' },
    { label: 'Ödül', sub: awarded ? `${aw.length} kalem` : undefined, state: awarded ? 'done' : 'todo' },
    { label: 'PO · kapanış', state: r.status === 'closed' ? 'done' : r.status === 'awarded' ? 'current' : 'todo' },
  ];

  let suggest: any[] = [];
  if (tab === 'teklifci') {
    let q = supabase.from('vendors').select('id, name, vendor_type, city, category_codes, status').eq('status', 'active').order('name').limit(500);
    if (searchParams.tum !== '1' && r.category_code) q = q.contains('category_codes', [r.category_code]);
    if (searchParams.ara) q = q.ilike('name', `%${searchParams.ara}%`);
    suggest = (await q).data ?? [];
  }

  return (
    <div>
      <PageHead title={r.title} back={{ href: '/app/rfq', label: 'Teklif talepleri' }}
        status={<><StatusMark s={r.status} label={RFQ_STATUS.find(([k]) => k === r.status)?.[1]} /><span title="Canlı RFQ başarı skoru: rekabet (en az 3 teklif) %60 + teknik değerlendirme tamlığı %40" className="inline-flex items-center gap-1.5 text-[12px] text-muted"><Ring value={score} size={30} stroke={4} tone={score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'danger'} label={score} />skor</span></>}
        cells={[['RFQ', <span key="n" className="code">{r.number}</span>], ['Tür', RFQ_TYPE.find(([k]) => k === r.rfq_type)?.[1]], ['Talep', r.mr?.number ?? '—'], ['Son gün', r.due_date ? fmtDate(r.due_date) : '—'], ['Bütçe', r.budget ? <span key="b" className="num">{fmtNum(r.budget)} TRY</span> : '—']]}
        meta={<><span className="code text-ink">{r.number}</span><span>{RFQ_TYPE.find(([k]) => k === r.rfq_type)?.[1]}</span>{r.mr && <Link href={`/app/requisitions/${r.mr.id}`} className="text-gold hover:underline">{r.mr.number}</Link>}{r.due_date && <span className={open && dLeft !== null && dLeft < 0 ? 'text-danger' : ''}>Son gün {fmtDate(r.due_date)}{open && dLeft !== null ? ` · ${dLeft < 0 ? `${-dLeft} gün geçti` : `${dLeft} gün kaldı`}` : ''}</span>}{r.budget ? <span>Bütçe {fmtNum(r.budget)} TRY</span> : null}</>}>
        {r.status === 'awarded' && <form action={setRfqStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="closed" /><button className="btn-ghost">Kapat</button></form>}
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={life} /></div>
      <Tabs base={`/app/rfq/${r.id}`} cur={tab} tabs={[['ana', 'Ana'], ['teklifci', `Teklifçiler (${active.length})`], ['kalem', `Kalemler (${lines?.length ?? 0})`], ['teklif', 'Teklif girişi'], ['teknik', 'Teknik değerlendirme'], ['tablo', 'Teklif tablosu'], ['odul', 'Ödül ve PO'], ['iletisim', `Soru-cevap / iletişim (${msgs?.length ?? 0})`]]} />

      {tab === 'ana' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <form action={updateRfq} className="card grid gap-3 p-4 sm:grid-cols-2 lg:col-span-2">
            <input type="hidden" name="id" value={r.id} />
            <div className="sm:col-span-2"><label className="label">Başlık</label><input name="title" defaultValue={r.title} className="input" /></div>
            <div><label className="label">Tür</label><select name="rfq_type" defaultValue={r.rfq_type} className="input">{RFQ_TYPE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div><label className="label">Kategori</label><select name="category_code" defaultValue={r.category_code ?? ''} className="input"><option value="">—</option>{(cats ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</select></div>
            <div><label className="label">Teklif son günü {!open && '(kilitli)'}</label><DateField name="due_date" defaultValue={r.due_date ?? ''} disabled={!open} className="input" /></div>
            <div><label className="label">Soru-cevap son günü {!open && '(kilitli)'}</label><DateField name="qa_deadline" defaultValue={r.qa_deadline ?? ''} disabled={!open} className="input" /></div>
            <div><label className="label">Alıcı</label><select name="buyer" defaultValue={r.buyer ?? ''} className="input"><option value="">—</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select></div>
            <div><label className="label">Bütçe (TRY)</label><input name="budget" defaultValue={r.budget ?? ''} className="input" /></div>
            <div className="sm:col-span-2"><label className="label">Değerlendirme kriterleri</label><textarea name="eval_criteria" defaultValue={r.eval_criteria ?? ''} rows={2} placeholder="ör. fiyat %70, teslim %20, teknik %10" className="input" /></div>
            <div className="sm:col-span-2"><button className="btn-gold">Kaydet</button></div>
          </form>
          <section className="card space-y-3 p-4 text-sm">
            <form action={setRfqRules} className="space-y-2 border-b border-border pb-3">
              <input type="hidden" name="id" value={r.id} /><p className="kicker">RFQ kuralları</p>
              <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="tbe_required" defaultChecked={r.tbe_required} /> Teknik değerlendirmesi tamamlanmayan tedarikçi fiyat giremez</label>
              <label className="flex items-center gap-2 text-[12px]">Miktar toleransı (MR'a göre) %<input name="qty_tolerance_pct" defaultValue={r.qty_tolerance_pct ?? 0} className="input !w-16 !py-0.5" /></label>
              <button className="btn-ghost !py-1 text-[12px]">Kuralları kaydet</button>
            </form>
            <div className="space-y-1 border-b border-border pb-3"><p className="kicker">RFQ ekibi</p>
              <p className="text-[11px] text-muted">Saha mühendisi, tasarım, vekil, bütçe sahibi… Tedarikçi yazışmaları e-posta yerine RFQ içinde kalsın diye birden çok sahip ve değerlendirici.</p>
              {(members ?? []).map((m) => <div key={m.user_id + m.role} className="flex items-center gap-2 text-[12px]"><span className="flex-1">{displayName((people ?? []).find((p) => p.id === m.user_id) ?? { email: m.user_id } as any)}</span><span className="text-muted">{ROLES.find((x) => x[0] === m.role)?.[1]}</span><form action={removeRfqMember}><input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="user_id" value={m.user_id} /><input type="hidden" name="role" value={m.role} /><button className="text-danger">✕</button></form></div>)}
              <form action={addRfqMember} className="flex gap-1"><input type="hidden" name="rfq_id" value={r.id} /><select name="user_id" className="input !py-1 text-[12px]">{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select><select name="role" className="input !w-36 !py-1 text-[12px]">{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="btn-ghost !py-1 text-[12px]">+</button></form>
            </div>
            <p className="kicker">Özet</p>
            <p>Davetli {active.length} · teklif veren {quoted.length} · teknik değerlendirilen {evaluated.length}</p>
            <p>Teklif turu: {maxRound}</p>
            {r.status === 'cancelled' && <p className="text-danger">İptal: {r.cancel_code} · {r.cancel_reason}</p>}
            {open && (
              <form action={cancelRfq} className="space-y-2 border-t border-border pt-3">
                <p className="kicker">İptal et</p>
                <select name="cancel_code" className="input"><option value="">Gerekçe kodu</option>{CANCEL.map(([k, l]) => <option key={k} value={k}>{k} · {l}</option>)}</select>
                <input name="cancel_reason" placeholder="Açıklama (zorunlu)" className="input" />
                <button className="btn-danger">RFQ'yu iptal et</button>
              </form>
            )}
          </section>
        </div>
      )}

      {tab === 'teklifci' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
          <section className="card p-4">
            <p className="kicker">Davetli teklifçiler</p>
            <table className="tbl mt-2"><thead><tr><th>Tedarikçi</th><th>Durum</th><th>Davet</th><th /></tr></thead>
              <tbody>{B.map((b: any) => (
                <tr key={b.vendor_id} className={b.status === 'declined' ? 'opacity-50' : ''}><td>{b.vendors?.name}</td><td>{b.status === 'quoted' ? 'Teklif verdi' : b.status === 'declined' ? `Pasif ${fmtDateTime(b.passive_at)}` : 'Davetli'}</td><td className="text-[11px]">{fmtDate(b.invited_at)}</td>
                  <td><form action={setBidderPassive}><input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="vendor_id" value={b.vendor_id} /><input type="hidden" name="on" value={b.status === 'declined' ? '0' : '1'} /><button className="text-[12px] text-muted hover:text-gold">{b.status === 'declined' ? 'Aktif yap' : 'Pasif yap'}</button></form></td></tr>
              ))}</tbody></table>
            {!B.length && <p className="mt-2 text-sm text-muted">Henüz davet yok.</p>}
          </section>
          <section className="card p-4">
            <div className="flex items-center gap-2"><p className="kicker flex-1">Tedarikçi önerisi {r.category_code && searchParams.tum !== '1' ? `· kategori ${r.category_code}` : '· tümü'}</p>
              <Link href={`?sekme=teklifci${searchParams.tum === '1' ? '' : '&tum=1'}`} className="text-[12px] text-gold">{searchParams.tum === '1' ? 'Yalnız kategori' : 'Tüm tedarikçiler'}</Link></div>
            <form className="mt-2"><input type="hidden" name="sekme" value="teklifci" />{searchParams.tum && <input type="hidden" name="tum" value="1" />}<input name="ara" defaultValue={searchParams.ara} placeholder="Ada göre ara" className="input" /></form>
            <form action={inviteMany} className="mt-2">
              <input type="hidden" name="rfq_id" value={r.id} />
              <div className="max-h-80 overflow-y-auto rounded-lg border border-border/60">
                {suggest.filter((v) => !B.some((b: any) => b.vendor_id === v.id)).map((v) => (
                  <label key={v.id} className="flex items-center gap-2 border-b border-border/40 px-2 py-1.5 text-sm"><input type="checkbox" name="vendor_id" value={v.id} defaultChecked={!!r.category_code && searchParams.tum !== '1'} /><span className="flex-1">{v.name}</span><span className="text-[11px] text-muted">{v.city} · {(v.category_codes ?? []).join(', ')}</span></label>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-muted">Kategoride önerilen tüm tedarikçiler işaretli gelir (RFQ başarısı için hepsini davet edin).</p>
              <button className="btn-gold mt-2">Seçilenleri davet et</button>
            </form>
          </section>
        </div>
      )}

      {tab === 'kalem' && (
        <section className="card m-4 sm:m-6 p-4">
          <table className="tbl"><thead><tr><th>#</th><th>Tanım</th><th className="text-end">Miktar</th><th>Birim</th><th>MR kalemi</th></tr></thead>
            <tbody>{(lines ?? []).map((l) => <tr key={l.id}><td className="font-mono">{fmtNum(l.item_no)}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)}</td><td>{l.unit}</td><td className="text-[11px] text-muted">{l.mr_line_id ? 'bağlı' : 'serbest'}</td></tr>)}</tbody></table>
          {open && <form action={addRfqLine} className="mt-3 grid gap-2 sm:grid-cols-6"><input type="hidden" name="rfq_id" value={r.id} /><input name="item_no" placeholder="#" className="input" /><input name="description" required placeholder="Tanım" className="input sm:col-span-3" /><input name="qty" required placeholder="Miktar" className="input" /><input name="unit" defaultValue="EA" className="input" /><button className="btn-ghost sm:col-span-6 sm:w-32">+ Kalem</button></form>}
        </section>
      )}

      {tab === 'teklif' && (
        <div className="space-y-4 p-4 sm:p-6">
          {active.map((b: any) => (
            <form key={b.vendor_id} action={saveQuotes} className="card overflow-x-auto p-4">
              <input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="vendor_id" value={b.vendor_id} />
              <div className="flex flex-wrap items-end gap-2">
                <p className="me-auto font-medium">{b.vendors?.name} {b.tech_result === 'rejected' && <span className="text-danger">· teknik ret</span>}{r.tbe_required && (!b.tech_result || b.tech_result === 'pending') && <span className="text-warn"> · teknik değerlendirme eksik, fiyat girilemez</span>}<span className="ms-2 text-[11px] text-muted">doldurulan: {(lines ?? []).length ? Math.round(((lines ?? []).filter((l) => latest(l.id, b.vendor_id)?.unit_price !== undefined && latest(l.id, b.vendor_id)?.unit_price !== null).length / (lines ?? []).length) * 100) : 0}%</span></p>
                <label className="text-[11px] text-muted">Tur<input name="round" defaultValue={maxRound} className="input !w-14 !py-1" /></label>
                <label className="text-[11px] text-muted">Para<select name="currency" defaultValue={b.currency ?? 'TRY'} className="input !w-20 !py-1"><option>TRY</option><option>USD</option><option>EUR</option></select></label>
                <label className="text-[11px] text-muted">Teslim (gün)<input name="lead_days" defaultValue={b.lead_days ?? ''} className="input !w-20 !py-1" /></label>
                <label className="text-[11px] text-muted">Ödeme koşulu<input name="payment_terms" defaultValue={b.payment_terms ?? ''} className="input !w-36 !py-1" /></label>
                <label className="text-[11px] text-muted">Teslim şekli<input name="delivery_terms" defaultValue={b.delivery_terms ?? ''} className="input !w-28 !py-1" /></label>
                <label className="text-[11px] text-muted">Geçerlilik<DateField name="validity_date" defaultValue={b.validity_date ?? ''} className="input !w-36 !py-1" /></label>
              </div>
              <table className="tbl mt-2"><thead><tr><th>#</th><th>Tanım</th><th className="text-end">Miktar</th><th>Birim fiyat</th><th>Bedelsiz</th><th>Uygunsuz</th><th>Not</th></tr></thead>
                <tbody>{(lines ?? []).map((l) => { const q = latest(l.id, b.vendor_id); return (
                  <tr key={l.id}><td className="font-mono">{fmtNum(l.item_no)}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)} {l.unit}</td>
                    <td><input name={'p_' + l.id} defaultValue={q?.unit_price ?? ''} placeholder="boş = teklif yok" className="input !w-28 !py-1" /></td><td className="text-center"><input type="checkbox" name={'free_' + l.id} defaultChecked={q?.unit_price === 0} /></td><td className="text-center"><input type="checkbox" name={'nc_' + l.id} defaultChecked={q ? !q.compliant : false} /></td><td><input name={'r_' + l.id} defaultValue={q?.remarks ?? ''} className="input !py-1" /></td></tr>); })}</tbody></table>
              <button className="btn-gold mt-2">Teklifi kaydet</button>
            </form>
          ))}
          {!active.length && <p className="text-sm text-muted">Önce teklifçi davet edin.</p>}
        </div>
      )}

      {tab === 'teknik' && (
        <section className="card m-4 sm:m-6 p-4">
          <p className="text-[13px] text-muted">Teklif veren her tedarikçi için teknik değerlendirme zorunludur. Teknik reddedilenin fiyatı ödülde dikkate alınmaz.</p>
          <div className="mt-3 space-y-2">{quoted.map((b: any) => (
            <form key={b.vendor_id} action={saveTech} className="grid items-center gap-2 rounded-lg border border-border/60 p-2 sm:grid-cols-6">
              <input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="vendor_id" value={b.vendor_id} />
              <span className="sm:col-span-2">{b.vendors?.name}</span>
              <select name="tech_result" defaultValue={b.tech_result ?? 'pending'} className="input">{TECH.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name="tech_notes" defaultValue={b.tech_notes ?? ''} placeholder="Gerekçe / şart" className="input sm:col-span-2" />
              <button className="btn-ghost">Kaydet</button>
            </form>))}</div>
          {!quoted.length && <p className="mt-2 text-sm text-muted">Teklif veren yok.</p>}
        </section>
      )}

      {tab === 'tablo' && (
        <section className="card m-4 sm:m-6 overflow-x-auto p-4">
          <p className="kicker">Teklif karşılaştırma tablosu (bid tab) · son tur fiyatları · en düşük uygun teklif yeşil</p>
          <table className="tbl mt-2"><thead><tr><th>#</th><th>Tanım</th><th className="text-end">Miktar</th>{quoted.map((b: any) => <th key={b.vendor_id} className="text-end">{b.vendors?.name}<span className="block text-[10px] font-normal normal-case">{b.currency} · {b.lead_days ?? '?'} gün · {TECH.find(([k]) => k === (b.tech_result ?? 'pending'))?.[1]}</span></th>)}</tr></thead>
            <tbody>{(lines ?? []).map((l) => {
              const okQ = quoted.filter((b: any) => b.tech_result !== 'rejected').map((b: any) => latest(l.id, b.vendor_id)).filter((q) => q && q.compliant && q.unit_price !== null) as any[];
              const min = okQ.length ? Math.min(...okQ.map((q) => Number(q.unit_price))) : null;
              return <tr key={l.id}><td className="font-mono">{fmtNum(l.item_no)}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)} {l.unit}</td>
                {quoted.map((b: any) => { const q = latest(l.id, b.vendor_id); const best = q && min !== null && Number(q.unit_price) === min && q.compliant && b.tech_result !== 'rejected';
                  return <td key={b.vendor_id} className={`text-end ${best ? 'bg-ok/15 text-ok' : ''} ${q && !q.compliant ? 'text-danger' : ''}`}>{q ? `${fmtNum(q.unit_price, 4)}` : '—'}{q?.remarks ? <span className="block text-[10px] text-muted">{q.remarks}</span> : null}</td>; })}</tr>;
            })}
              <tr className="font-medium"><td /><td>Toplam</td><td />{quoted.map((b: any) => { const t = vendorTotal(b.vendor_id); const ok = quoted.filter((x: any) => x.tech_result !== 'rejected').map((x: any) => vendorTotal(x.vendor_id)).filter((x) => x > 0); const lo = ok.length ? Math.min(...ok) : 0; const hi = ok.length ? Math.max(...ok) : 1; return (
                <td key={b.vendor_id} className="text-end"><span className="block tabular-nums">{fmtNum(t)}</span>{t > 0 && <span className="mt-1 block"><Bar value={t - lo + hi * 0.05} max={hi - lo + hi * 0.05} tone={t === lo && b.tech_result !== 'rejected' ? 'ok' : 'muted'} h={4} /></span>}{t === lo && t > 0 && b.tech_result !== 'rejected' && <span className="mt-1 inline-block"><Pill tone="ok">en düşük</Pill></span>}</td>); })}</tr>
              {r.budget ? <tr className="text-[12px] text-muted"><td /><td>Bütçeye göre fark</td><td />{quoted.map((b: any) => <td key={b.vendor_id} className="text-end">{fmtNum(((r.budget - vendorTotal(b.vendor_id)) / r.budget) * 100, 1)}%</td>)}</tr> : null}
            </tbody></table>
          <p className="mt-2 text-[11px] text-muted">Teklif tablosu gizlidir: yalnız RFQ'yu görebilenler görür. Onaylı halini PO'nun "Teklif tablosu" ekine koyun.</p>
        </section>
      )}

      {tab === 'odul' && (
        <div className="space-y-4 p-4 sm:p-6">
          <form action={saveAwards} className="card overflow-x-auto p-4">
            <input type="hidden" name="rfq_id" value={r.id} />
            <div className="flex items-center gap-2"><p className="kicker flex-1">Kalem bazında ödül (bölünmüş ödül olabilir)</p><button name="mode" value="lowest" className="btn-ghost">Her kalemi en düşük uygun teklife ver</button></div>
            <table className="tbl mt-2"><thead><tr><th>#</th><th>Tanım</th><th className="text-end">Miktar</th>{quoted.map((b: any) => <th key={b.vendor_id}>{b.vendors?.name}</th>)}</tr></thead>
              <tbody>{(lines ?? []).map((l) => <tr key={l.id}><td className="font-mono">{fmtNum(l.item_no)}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)}</td>
                {quoted.map((b: any) => { const a = aw.find((x) => x.rfq_line_id === l.id && x.vendor_id === b.vendor_id); return <td key={b.vendor_id}><input name={`a_${l.id}_${b.vendor_id}`} defaultValue={a?.qty ?? ''} placeholder={latest(l.id, b.vendor_id)?.unit_price != null ? fmtNum(latest(l.id, b.vendor_id)!.unit_price, 2) : ''} disabled={b.tech_result === 'rejected'} className="input !w-24 !py-1" /></td>; })}</tr>)}</tbody></table>
            <button name="mode" value="manual" className="btn-gold mt-2">Ödülü kaydet</button>
          </form>
          <section className="card p-4">
            <p className="kicker">Kazananlar → taslak PO</p>
            <div className="mt-2 space-y-2">{Array.from(new Set(aw.map((a) => a.vendor_id))).map((vid) => { const b: any = B.find((x: any) => x.vendor_id === vid); const amt = aw.filter((a) => a.vendor_id === vid).reduce((s, a) => s + Number(a.qty) * Number(latest(a.rfq_line_id, vid)?.unit_price ?? 0), 0);
              return <form key={vid} action={createPoFromAward} className="flex items-center gap-3 rounded-lg border border-border/60 p-2"><input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="vendor_id" value={vid} /><span className="flex-1">{b?.vendors?.name} · {aw.filter((a) => a.vendor_id === vid).length} kalem · {fmtNum(amt)} {b?.currency}</span><button className="btn-gold">PO oluştur</button></form>; })}</div>
            {!aw.length && <p className="mt-2 text-sm text-muted">Henüz ödül yok.</p>}
          </section>
        </div>
      )}

      {tab === 'iletisim' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <section className="card p-4 lg:col-span-2">
            <p className="kicker">Tüm tedarikçi iletişimi RFQ içinde kayıtlı (denetim için)</p>
            <ul className="mt-3 space-y-2 text-sm">{(msgs ?? []).map((m) => <li key={m.id} className={`rounded-lg p-2 ${m.kind === 'answer' ? 'ms-8 bg-surface-2' : 'bg-surface-2/50'}`}><p className="text-[11px] text-muted">{({ question: 'Soru', answer: 'Cevap', note: 'Not', call: 'Telefon', email: 'E-posta' } as any)[m.kind]} · {B.find((b: any) => b.vendor_id === m.vendor_id)?.vendors?.name ?? 'Tüm teklifçiler'} · {who(m.author)} · {fmtDateTime(m.created_at)}</p><p>{m.body}</p></li>)}</ul>
          </section>
          <form action={addMessage} className="card h-fit space-y-2 p-4">
            <input type="hidden" name="rfq_id" value={r.id} />
            <p className="kicker">Kayıt ekle {r.qa_deadline && <span className="normal-case text-muted">· S&C son gün {fmtDate(r.qa_deadline)}</span>}</p>
            <select name="kind" className="input"><option value="question">Soru (tedarikçiden)</option><option value="answer">Cevap (tüm teklifçilere)</option><option value="note">Not</option><option value="call">Telefon görüşmesi</option><option value="email">E-posta özeti</option></select>
            <select name="vendor_id" className="input"><option value="">Tüm teklifçiler</option>{B.map((b: any) => <option key={b.vendor_id} value={b.vendor_id}>{b.vendors?.name}</option>)}</select>
            <textarea name="body" required rows={4} className="input" />
            <button className="btn-gold">Kaydet</button>
          </form>
        </div>
      )}
    </div>
  );
}
