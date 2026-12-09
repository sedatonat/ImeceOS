import { numberInput } from '@/lib/number';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import { Empty, Props, Section, SidePanel, Stat, StatGrid, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { COST_TYPES, ctName, fxTo, loadProjects, loadRevenue, resolveCur, STATUS_TR } from '@/lib/finance';
import { CostNav, Help, N0, Nz, P0, ProjectBar } from '../nav';
import { createCco, createPco, saveCoLine, savePrimeContract, saveSovLine, setCcoStatus, setPcoStatus } from '../fin-actions';

/** Sözleşmeler: işveren sözleşmesi + hakediş planı (SOV) + işveren değişiklikleri (PCO) · taahhütler (PO/SC) + taahhüt değişiklikleri (CCO). */
export default async function Sozlesmeler({ searchParams }: { searchParams: { p?: string; sekme?: string; co?: string; cco?: string; durum?: string; pb?: string; kur?: string } }) {
  const { supabase, user } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const sekme = searchParams.sekme === 'taahhut' ? 'taahhut' : 'isveren';
  const rev = await loadRevenue(supabase, pid, C.cur);
  const { data: wps } = await supabase.from('wps_nodes').select('code, name').order('code');
  const base = `/app/maliyet/sozlesmeler?p=${pid}&sekme=${sekme}`;
  const k = rev.contracts[0];
  const sov = rev.sov.filter((s: any) => s.contract_id === k?.id);
  const billedPct = new Map<string, number>();
  const lastBill = rev.bills.filter((b: any) => b.contract_id === k?.id && ['certified', 'paid'].includes(b.status)).sort((a: any, b: any) => b.period_no - a.period_no)[0];
  for (const l of (lastBill?.fin_client_billing_lines ?? []) as any[]) billedPct.set(l.sov_id, Number(l.cum_pct));
  const coLine = (c: any) => ({ r: rev.coSum(c, 'revenue_amount'), c: rev.coSum(c, 'cost_amount') });

  // Taahhüt sekmesi
  let commit: any[] = [], ccos: any[] = [];
  if (sekme === 'taahhut' || searchParams.cco) {
    const rate = (await fxTo(supabase, C.cur)).rate;
    const [{ data: pos }, { data: cc }] = await Promise.all([
      supabase.from('po').select('id, number, title, status, po_type, currency, retention_pct, vendors(name), po_lines:po_lines_r(qty, unit_price, deleted)').eq('project_id', pid).in('status', ['waiting', 'approved', 'closed']).order('number'),
      supabase.from('fin_commitment_cos').select('*, po(number, title, currency), fin_commitment_co_lines(*)').eq('project_id', pid).order('number', { ascending: false }),
    ]);
    ccos = cc ?? [];
    const ids = (pos ?? []).map((p) => p.id);
    const [{ data: hks }, { data: hkl }, { data: inv }] = await Promise.all([
      ids.length ? supabase.from('hakedis').select('id, po_id, period_no, status').in('po_id', ids).in('status', ['approved', 'paid']) : Promise.resolve({ data: [] as any[] }),
      ids.length ? supabase.from('v_hakedis_lines').select('hakedis_id, po_id, cum_qty, unit_price').in('po_id', ids) : Promise.resolve({ data: [] as any[] }),
      ids.length ? supabase.from('invoices').select('po_id, net_amount, status').in('po_id', ids).in('status', ['approved', 'paid']) : Promise.resolve({ data: [] as any[] }),
    ]);
    commit = (pos ?? []).map((p: any) => {
      const r = rate(p.currency);
      const orig = (p.po_lines ?? []).filter((l: any) => !l.deleted).reduce((a: number, l: any) => a + Number(l.qty) * Number(l.unit_price), 0) * r;
      const my = ccos.filter((c) => c.po_id === p.id);
      const sumC = (st: string[]) => my.filter((c) => st.includes(c.status)).reduce((a, c) => a + (c.fin_commitment_co_lines ?? []).reduce((x: number, l: any) => x + Number(l.amount), 0), 0) * r;
      const last = ((hks ?? []) as any[]).filter((h) => h.po_id === p.id).sort((a, b) => b.period_no - a.period_no)[0];
      const done = last ? ((hkl ?? []) as any[]).filter((l) => l.hakedis_id === last.id).reduce((a, l) => a + Number(l.cum_qty) * Number(l.unit_price), 0) * r : ((inv ?? []) as any[]).filter((i) => i.po_id === p.id).reduce((a, i) => a + Number(i.net_amount), 0) * r;
      const revised = orig + sumC(['approved']);
      return { ...p, orig, appr: sumC(['approved']), pend: sumC(['pending']), revised, done, ret: last ? (done * Number(p.retention_pct ?? 0)) / 100 : 0, rem: revised - done, via: last ? `Hakediş #${last.period_no}` : 'Fatura' };
    });
  }
  const openCo = searchParams.co ? rev.cos.find((c: any) => c.id === searchParams.co) : null;
  const openCoLines = openCo ? (await supabase.from('fin_prime_co_lines').select('*').eq('co_id', openCo.id)).data ?? [] : [];
  const openCco = searchParams.cco ? (ccos.find((c) => c.id === searchParams.cco) ?? (await supabase.from('fin_commitment_cos').select('*, po(number, title, currency), fin_commitment_co_lines(*)').eq('id', searchParams.cco).maybeSingle()).data) : null;
  const pcoTabs = searchParams.durum ?? 'all';
  const pcoList = rev.cos.filter((c: any) => pcoTabs === 'all' || c.status === pcoTabs || (pcoTabs === 'open' && ['draft', 'submitted', 'pending'].includes(c.status)));

  return (
    <div>
      <PageHead title="Sözleşmeler" kicker={`İşveren sözleşmesi · hakediş planı (SOV) · PCO · taahhütler · CCO · ${C.cur}`} />
      <CostNav at="/app/maliyet/sozlesmeler" p={pid} pb={C.pb} kur={C.kur} />
      <Tabs base="/app/maliyet/sozlesmeler" cur={sekme} keep={{ p: pid }} tabs={[['isveren', 'İşveren sözleşmesi'], ['taahhut', 'Taahhütler (PO · taşeron)']]} />
      <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} keep={{ sekme }} cur={C} />

        {sekme === 'isveren' && <>
          <StatGrid cols={4}>
            <Stat label="Orijinal sözleşme" value={N0(rev.original)} />
            <Stat label="Onaylı değişiklik (PCO)" value={N0(rev.approvedCo)} sub={rev.pendingCo ? `Bekleyen ${N0(rev.pendingCo)}` : undefined} tone={rev.approvedCo ? 'ok' : undefined} />
            <Stat label="Revize sözleşme" value={N0(rev.revised)} />
            <Stat label="Onaylı hakediş (kümülatif)" value={N0(rev.billed)} sub={rev.revised ? `${P0(rev.billed / rev.revised)} · son ${fmtDate(rev.billedAt)}` : undefined} bar={rev.revised ? { v: rev.billed, max: rev.revised } : undefined} />
          </StatGrid>

          <Section title={k ? `${k.number} · ${k.title}` : 'İşveren sözleşmesi'} sub={k ? `${k.client_name ?? 'İşveren'} · ${k.currency} · teminat %${k.retention_pct} · KDV %${k.vat_pct} · ödeme ${k.payment_days} gün${k.escalation_enabled ? ' · fiyat farkı açık' : ''}${k.withholding_enabled ? ` · stopaj %${k.withholding_pct}` : ''}${k.vat_wh_enabled ? ` · KDV tevkifatı ${k.vat_wh_num}/${k.vat_wh_den}` : ''}` : 'Projenin ana (prime) sözleşmesini tanımlayın'}>
            <details open={!k}>
              <summary className="cursor-pointer text-[12px] text-gold">{k ? 'Sözleşme bilgilerini düzenle' : 'Sözleşme oluştur'}</summary>
              <form action={savePrimeContract} className="mt-3 grid gap-2 sm:grid-cols-6">
                <input type="hidden" name="project_id" value={pid} />{k && <input type="hidden" name="id" value={k.id} />}
                <input name="number" defaultValue={k?.number ?? 'PC-01'} placeholder="No" className="input" /><input name="title" defaultValue={k?.title ?? ''} placeholder="Başlık" className="input sm:col-span-2" /><input name="client_name" defaultValue={k?.client_name ?? ''} placeholder="İşveren" className="input sm:col-span-2" /><input name="currency" defaultValue={k?.currency ?? 'TRY'} className="input" />
                <label className="text-[11px] text-muted">Teminat %<input name="retention_pct" defaultValue={k?.retention_pct ?? 5} className="input" /></label>
                <label className="text-[11px] text-muted">Avans tutarı<input name="advance_amount" defaultValue={k?.advance_amount ?? 0} className="input" /></label>
                <label className="text-[11px] text-muted">KDV %<input name="vat_pct" defaultValue={k?.vat_pct ?? 20} className="input" /></label>
                <label className="text-[11px] text-muted">Ödeme günü<input name="payment_days" defaultValue={k?.payment_days ?? 30} className="input" /></label>
                <label className="text-[11px] text-muted">Başlangıç<DateField name="start_date" defaultValue={k?.start_date ?? ''} className="input" /></label>
                <label className="text-[11px] text-muted">Bitiş<DateField name="end_date" defaultValue={k?.end_date ?? ''} className="input" /></label>
                <fieldset className="grid gap-2 rounded-xl border border-border p-3 sm:col-span-3">
                  <label className="flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" name="escalation_enabled" defaultChecked={!!k?.escalation_enabled} /> Fiyat farkı (endeksli) uygulanır</label>
                  <label className="text-[11px] text-muted">Sabit katsayı B (fiyat farkına giren pay)<input name="escalation_b" defaultValue={k?.escalation_b ?? 0.9} className="input" /></label>
                  <label className="text-[11px] text-muted">Endeksler · her satır: kod;ad;ağırlık;temel endeks (ağırlıklar toplamı 1)
                    <textarea name="escalation_weights" rows={4} className="input font-mono text-[12px]" defaultValue={((k?.escalation_weights ?? []) as any[]).map((w) => `${w.code};${w.name};${w.weight};${w.base}`).join('\n')} placeholder={'UFE;Yİ-ÜFE genel;0,40;3421,50\nIS;Asgari ücret endeksi;0,30;100\nDEM;İnşaat demiri;0,20;2985,10\nCIM;Çimento;0,10;2710,30'} /></label>
                  <p className="text-[11px] text-muted">F = bu dönem iş × B × (Pn − 1), Pn = Σ ağırlık × (dönem endeksi ÷ temel endeks).</p>
                </fieldset>
                <fieldset className="grid content-start gap-2 rounded-xl border border-border p-3 sm:col-span-3">
                  <label className="flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" name="withholding_enabled" defaultChecked={!!k?.withholding_enabled} /> Stopaj (gelir/kurumlar vergisi kesintisi) uygulanır</label>
                  <label className="text-[11px] text-muted">Stopaj %<input name="withholding_pct" defaultValue={k?.withholding_pct ?? 3} className="input" /></label>
                  <p className="text-[11px] text-muted">Matrah: bu dönem iş + fiyat farkı. Oran sözleşmeye ve mevzuata göre girilir.</p>
                  <label className="mt-2 flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" name="vat_wh_enabled" defaultChecked={!!k?.vat_wh_enabled} /> KDV tevkifatı uygulanır</label>
                  <span className="flex items-center gap-1 text-[11px] text-muted">Oran <input name="vat_wh_num" defaultValue={k?.vat_wh_num ?? 4} className="input !w-16 text-end" /> / <input name="vat_wh_den" defaultValue={k?.vat_wh_den ?? 10} className="input !w-16 text-end" /> <span>(inşaat işlerinde 4/10)</span></span>
                </fieldset>
                <button className="btn-gold sm:col-span-6 sm:justify-self-start">Kaydet</button>
              </form>
            </details>
          </Section>

          {k && <Section title="Hakediş planı (SOV)" sub="İşverene faturalanan kalemler · her satır bir WPS'e bağlı · PCO onaylanınca gelir satırları otomatik eklenir" pad={false}>
            <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>Kod</th><th>Açıklama</th><th>WPS</th><th className="text-end">Miktar</th><th>Birim</th><th className="text-end">Birim fiyat</th><th className="text-end">Tutar</th><th className="text-end">Faturalanan %</th><th></th></tr></thead>
              <tbody>{sov.map((s: any) => (
                <tr key={s.id}><td colSpan={9} className="!p-0">
                  <form action={saveSovLine} className="grid grid-cols-[90px_2fr_100px_90px_60px_110px_130px_90px_auto] items-center gap-1 px-2 py-1">
                    <input type="hidden" name="id" value={s.id} /><input type="hidden" name="contract_id" value={k.id} /><input type="hidden" name="sort" value={s.sort} />
                    <input name="code" defaultValue={s.code} className="input !py-1 font-mono text-[12px]" readOnly={!!s.co_id} />
                    <input name="description" defaultValue={s.description} className="input !py-1 text-[12px]" />
                    <input name="wps_code" defaultValue={s.wps_code ?? ''} list="wps" className="input !py-1 font-mono text-[12px]" />
                    <input name="qty" defaultValue={numberInput(s.qty)} className="input !py-1 text-end text-[12px]" /><input name="unit" defaultValue={s.unit ?? ''} className="input !py-1 text-[12px]" />
                    <input name="unit_price" defaultValue={s.unit_price ?? ''} className="input !py-1 text-end text-[12px]" />
                    <input name="amount" defaultValue={s.amount} className="input !py-1 text-end text-[12px]" readOnly={!!s.co_id} />
                    <span className="text-end text-[12px] tabular-nums">{billedPct.has(s.id) ? `%${billedPct.get(s.id)}` : '—'}{s.co_id && <span className="ms-1 chip">PCO</span>}</span>
                    <span className="flex gap-1">{!s.co_id && <><button className="btn-ghost !py-1 text-[11px]">Kaydet</button><button name="delete" value="1" className="text-[11px] text-danger">Sil</button></>}</span>
                  </form></td></tr>))}
                <tr><td colSpan={9} className="!p-0 bg-surface-2/40">
                  <form action={saveSovLine} className="grid grid-cols-[90px_2fr_100px_90px_60px_110px_130px_90px_auto] items-center gap-1 px-2 py-1.5">
                    <input type="hidden" name="contract_id" value={k.id} /><input type="hidden" name="sort" value={sov.length + 1} />
                    <input name="code" placeholder="Kod *" className="input !py-1 font-mono text-[12px]" /><input name="description" placeholder="Açıklama *" className="input !py-1 text-[12px]" /><input name="wps_code" list="wps" placeholder="WPS" className="input !py-1 font-mono text-[12px]" />
                    <input name="qty" placeholder="Miktar" className="input !py-1 text-end text-[12px]" /><input name="unit" placeholder="Birim" className="input !py-1 text-[12px]" /><input name="unit_price" placeholder="B. fiyat" className="input !py-1 text-end text-[12px]" /><input name="amount" placeholder="veya tutar" className="input !py-1 text-end text-[12px]" /><span /><button className="btn-gold !py-1 text-[11px]">Ekle</button>
                  </form></td></tr>
              </tbody>
              <tfoot><tr className="font-semibold"><td colSpan={6}>Toplam (orijinal + onaylı PCO)</td><td className="text-end tabular-nums">{N0(sov.reduce((a: number, s: any) => a + Number(s.amount), 0))}</td><td colSpan={2} /></tr></tfoot></table></div>
          </Section>}

          {k && <Section title="İşveren değişiklikleri (PCO)" sub="Taslak → işverene sunuldu → onaylandı · onaylı PCO revize bütçeye (C kolonu) ve sözleşmeye eklenir" pad={false} action={<a href={`${base}&co=new`} className="btn-ghost !py-1 text-[12px]">Yeni PCO</a>}>
            <div className="px-3"><StatusTabs cur={pcoTabs} href={(x) => `${base}&durum=${x}`} tabs={[{ k: 'all', l: 'Tümü', n: rev.cos.length }, { k: 'open', l: 'Açık', n: rev.cos.filter((c: any) => ['draft', 'submitted', 'pending'].includes(c.status)).length, tone: 'warn' }, { k: 'approved', l: 'Onaylı', n: rev.cos.filter((c: any) => c.status === 'approved').length, tone: 'ok' }, { k: 'rejected', l: 'Reddedildi', n: rev.cos.filter((c: any) => c.status === 'rejected').length, tone: 'danger' }]} /></div>
            <table className="tbl min-w-full"><thead><tr><th>No</th><th>Başlık</th><th className="text-end">Gelir</th><th className="text-end">Maliyet (bütçe)</th><th className="text-end">Marj</th><th>Durum</th><th>Olay</th></tr></thead>
              <tbody>{pcoList.map((c: any) => { const x = coLine(c); return <tr key={c.id}><td><Link href={`${base}&co=${c.id}`} scroll={false} className="code text-gold">{c.number}</Link></td><td>{c.title}</td><td className="text-end tabular-nums">{N0(x.r)}</td><td className="text-end tabular-nums">{N0(x.c)}</td><td className={`text-end tabular-nums ${x.r - x.c < 0 ? 'text-danger' : ''}`}>{N0(x.r - x.c)}</td><td><StatusPill s={c.status} label={STATUS_TR[c.status]} /></td><td>{c.event_id ? <Link href={`/app/maliyet/degisiklik/${c.event_id}`} className="text-[12px] text-gold">olay →</Link> : '—'}</td></tr>; })}</tbody></table>
            {!pcoList.length && <Empty compact title="PCO yok" text="Değişiklik olayından ya da 'Yeni PCO' ile oluşturulur." />}
          </Section>}
        </>}

        {sekme === 'taahhut' && <>
          <div className="card overflow-x-auto">
            <table className="tbl tbl-sticky min-w-full"><thead><tr><th>Sözleşme / sipariş</th><th>Firma</th><th>Tür</th><th>Durum</th><th className="text-end">Orijinal</th><th className="text-end">Onaylı CCO</th><th className="text-end">Bekleyen CCO</th><th className="text-end">Revize</th><th className="text-end">Gerçekleşen</th><th className="text-end">%</th><th className="text-end">Tutulan teminat</th><th className="text-end">Kalan</th></tr></thead>
              <tbody>{commit.map((p) => <tr key={p.id}>
                <td><Link href={`/app/siparisler/${p.id}`} className="code text-gold">{p.number ?? 'PO'}</Link><span className="ms-1 text-[12px]">{p.title}</span></td><td className="text-[12px]">{p.vendors?.name ?? '—'}</td><td className="text-[12px]">{ctName(p.po_type === 'SC' ? 'SUB' : p.po_type === 'SO' ? 'SRV' : 'MAT')}</td><td><StatusPill s={p.status} /></td>
                <td className="text-end tabular-nums">{N0(p.orig)}</td><td className="text-end tabular-nums">{Nz(p.appr)}</td><td className="text-end tabular-nums text-warn">{Nz(p.pend)}</td><td className="text-end tabular-nums font-semibold">{N0(p.revised)}</td>
                <td className="text-end tabular-nums" title={p.via}>{Nz(p.done)}</td><td className="text-end tabular-nums">{P0(p.revised ? p.done / p.revised : null)}</td><td className="text-end tabular-nums">{Nz(p.ret)}</td><td className="text-end tabular-nums">{N0(p.rem)}</td></tr>)}</tbody>
              <tfoot><tr className="font-semibold"><td colSpan={4}>Toplam</td>{(['orig', 'appr', 'pend', 'revised', 'done'] as const).map((x) => <td key={x} className="text-end tabular-nums">{N0(commit.reduce((a, p) => a + p[x], 0))}</td>)}<td /><td className="text-end tabular-nums">{N0(commit.reduce((a, p) => a + p.ret, 0))}</td><td className="text-end tabular-nums">{N0(commit.reduce((a, p) => a + p.rem, 0))}</td></tr></tfoot></table>
            {!commit.length && <Empty title="Taahhüt yok" text="Procurement'ta onaylanan siparişler ve taşeron sözleşmeleri burada görünür." />}
          </div>
          <Section title="Taahhüt değişiklikleri (CCO)" sub="Taslak → onay bekliyor → onaylı · onaylı CCO taahhüde (G), bekleyen CCO 'bekleyen maliyet değişikliği'ne (I) yazılır" pad={false} action={<a href={`${base}&cco=new`} className="btn-ghost !py-1 text-[12px]">Yeni CCO</a>}>
            <table className="tbl min-w-full"><thead><tr><th>No</th><th>Sözleşme</th><th>Başlık</th><th className="text-end">Tutar</th><th>Durum</th><th>Olay</th></tr></thead>
              <tbody>{ccos.map((c) => <tr key={c.id}><td><Link href={`${base}&cco=${c.id}`} scroll={false} className="code text-gold">{c.number}</Link></td><td className="code">{c.po?.number}</td><td>{c.title}</td><td className="text-end tabular-nums">{N0((c.fin_commitment_co_lines ?? []).reduce((a: number, l: any) => a + Number(l.amount), 0))}</td><td><StatusPill s={c.status} label={STATUS_TR[c.status]} /></td><td>{c.event_id ? <Link href={`/app/maliyet/degisiklik/${c.event_id}`} className="text-[12px] text-gold">olay →</Link> : '—'}</td></tr>)}</tbody></table>
            {!ccos.length && <Empty compact title="CCO yok" />}
          </Section>
        </>}
        <Help>
          <p><b>İşveren sözleşmesi</b> (prime contract) gelir tarafıdır: hakediş planı (SOV) satırları işveren hakedişinde kümülatif % ile faturalanır. <b>PCO</b> onaylanınca gelir satırı SOV'a, maliyet satırı revize bütçeye eklenir (Procore "Approved COs").</p>
          <p><b>Taahhütler</b>: Procurement'taki onaylı sipariş ve taşeron sözleşmeleri. Gerçekleşen, hakedişli sözleşmede son onaylı hakedişin kümülatifi, diğerlerinde onaylı faturalardır. Tutulan teminat = gerçekleşen × sözleşme teminat %'si.</p>
        </Help>
      </div>

      {searchParams.co === 'new' && k && (
        <SidePanel title="Yeni işveren değişikliği (PCO)" close={base}>
          <form action={createPco} className="space-y-3">
            <input type="hidden" name="project_id" value={pid} /><input type="hidden" name="contract_id" value={k.id} />
            <input name="title" required placeholder="Başlık *" className="input" /><input name="schedule_days" placeholder="Süre etkisi (gün)" className="input" />
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="grid grid-cols-[100px_70px_1fr] gap-1.5"><input name={`wps_code_${i}`} list="wps" placeholder="WPS" className="input !py-1.5 font-mono text-[12px]" /><select name={`cost_type_${i}`} className="input !py-1.5 text-[12px]"><option value="">Tür</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name={`description_${i}`} placeholder="Açıklama" className="input !py-1.5 text-[12px]" /><span /><input name={`revenue_amount_${i}`} placeholder="Gelir" className="input !py-1.5 text-end text-[12px]" /><input name={`cost_amount_${i}`} placeholder="Maliyet (bütçe)" className="input !py-1.5 text-end text-[12px]" /></div>)}
            <button className="btn-gold">Oluştur</button>
          </form>
        </SidePanel>)}
      {openCo && (
        <SidePanel wide title={<><span className="code text-gold">{openCo.number}</span> {openCo.title}</>} sub={<StatusPill s={openCo.status} label={STATUS_TR[openCo.status]} />} close={base}>
          <Props rows={[['Gelir', N0(coLine(openCo).r)], ['Maliyet (bütçe)', N0(coLine(openCo).c)], ['Marj', N0(coLine(openCo).r - coLine(openCo).c)], ['Oluşturma', fmtDate(openCo.created_at)], ['Onay', fmtDate(openCo.approved_at)]]} />
          <div className="mt-4 space-y-1">
            {openCoLines.map((l: any) => openCo.status === 'draft' ? (
              <form key={l.id} action={saveCoLine} className="grid grid-cols-[90px_60px_1fr_110px_110px_auto] gap-1"><input type="hidden" name="kind" value="pco" /><input type="hidden" name="co_id" value={openCo.id} /><input type="hidden" name="id" value={l.id} />
                <input name="wps_code" defaultValue={l.wps_code} list="wps" className="input !py-1 font-mono text-[12px]" /><select name="cost_type" defaultValue={l.cost_type ?? ''} className="input !py-1 text-[11px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name="description" defaultValue={l.description ?? ''} className="input !py-1 text-[12px]" /><input name="revenue_amount" defaultValue={l.revenue_amount} className="input !py-1 text-end text-[12px]" /><input name="cost_amount" defaultValue={l.cost_amount} className="input !py-1 text-end text-[12px]" /><span className="flex gap-1"><button className="btn-ghost !py-1 text-[11px]">✓</button><button name="delete" value="1" className="text-[11px] text-danger">Sil</button></span></form>
            ) : <div key={l.id} className="grid grid-cols-[90px_1fr_110px_110px] gap-2 rounded-lg bg-surface-2/50 px-2 py-1.5 text-[12px]"><span className="code">{l.wps_code}</span><span>{l.description}</span><span className="text-end tabular-nums">{N0(Number(l.revenue_amount))}</span><span className="text-end tabular-nums">{N0(Number(l.cost_amount))}</span></div>)}
            {openCo.status === 'draft' && <form action={saveCoLine} className="grid grid-cols-[90px_60px_1fr_110px_110px_auto] gap-1 pt-1"><input type="hidden" name="kind" value="pco" /><input type="hidden" name="co_id" value={openCo.id} /><input name="wps_code" list="wps" placeholder="WPS" className="input !py-1 font-mono text-[12px]" /><select name="cost_type" className="input !py-1 text-[11px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name="description" placeholder="Açıklama" className="input !py-1 text-[12px]" /><input name="revenue_amount" placeholder="Gelir" className="input !py-1 text-end text-[12px]" /><input name="cost_amount" placeholder="Maliyet" className="input !py-1 text-end text-[12px]" /><button className="btn-gold !py-1 text-[11px]">Ekle</button></form>}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {openCo.status === 'draft' && <form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="submitted" /><button className="btn-gold">İşverene sun</button></form>}
            {openCo.status === 'submitted' && <form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="pending" /><button className="btn-ghost">Pazarlıkta</button></form>}
            {['submitted', 'pending'].includes(openCo.status) && <><form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold">İşveren onayladı</button></form><form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="rejected" /><button className="btn-danger">Reddedildi</button></form></>}
            {['submitted', 'pending', 'rejected'].includes(openCo.status) && <form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="draft" /><button className="btn-ghost">Taslağa al</button></form>}
            {openCo.status !== 'void' && openCo.status !== 'approved' && <form action={setPcoStatus}><input type="hidden" name="id" value={openCo.id} /><input type="hidden" name="to" value="void" /><button className="text-[12px] text-muted hover:text-danger">İptal et</button></form>}
          </div>
        </SidePanel>)}
      {searchParams.cco === 'new' && (
        <SidePanel title="Yeni taahhüt değişikliği (CCO)" close={base}>
          <form action={createCco} className="space-y-3">
            <select name="po_id" required className="input"><option value="">Sözleşme / sipariş *</option>{commit.filter((p) => p.status !== 'waiting').map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select>
            <input name="title" required placeholder="Başlık *" className="input" />
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="grid grid-cols-[100px_70px_1fr_120px] gap-1.5"><input name={`wps_code_${i}`} list="wps" placeholder="WPS" className="input !py-1.5 font-mono text-[12px]" /><select name={`cost_type_${i}`} className="input !py-1.5 text-[12px]"><option value="">Tür</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name={`description_${i}`} placeholder="Açıklama" className="input !py-1.5 text-[12px]" /><input name={`amount_${i}`} placeholder="Tutar (±)" className="input !py-1.5 text-end text-[12px]" /></div>)}
            <button className="btn-gold">Oluştur</button>
          </form>
        </SidePanel>)}
      {openCco && searchParams.cco !== 'new' && (
        <SidePanel title={<><span className="code text-gold">{openCco.number}</span> {openCco.title}</>} sub={<>{openCco.po?.number} · <StatusPill s={openCco.status} label={STATUS_TR[openCco.status]} /></>} close={base}>
          <div className="space-y-1">
            {(openCco.fin_commitment_co_lines ?? []).map((l: any) => openCco.status === 'draft' ? (
              <form key={l.id} action={saveCoLine} className="grid grid-cols-[90px_60px_1fr_110px_auto] gap-1"><input type="hidden" name="kind" value="cco" /><input type="hidden" name="co_id" value={openCco.id} /><input type="hidden" name="id" value={l.id} />
                <input name="wps_code" defaultValue={l.wps_code} list="wps" className="input !py-1 font-mono text-[12px]" /><select name="cost_type" defaultValue={l.cost_type ?? ''} className="input !py-1 text-[11px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name="description" defaultValue={l.description ?? ''} className="input !py-1 text-[12px]" /><input name="amount" defaultValue={l.amount} className="input !py-1 text-end text-[12px]" /><span className="flex gap-1"><button className="btn-ghost !py-1 text-[11px]">✓</button><button name="delete" value="1" className="text-[11px] text-danger">Sil</button></span></form>
            ) : <div key={l.id} className="grid grid-cols-[90px_1fr_110px] gap-2 rounded-lg bg-surface-2/50 px-2 py-1.5 text-[12px]"><span className="code">{l.wps_code}</span><span>{l.description}</span><span className="text-end tabular-nums">{N0(Number(l.amount))}</span></div>)}
            {openCco.status === 'draft' && <form action={saveCoLine} className="grid grid-cols-[90px_60px_1fr_110px_auto] gap-1 pt-1"><input type="hidden" name="kind" value="cco" /><input type="hidden" name="co_id" value={openCco.id} /><input name="wps_code" list="wps" placeholder="WPS" className="input !py-1 font-mono text-[12px]" /><select name="cost_type" className="input !py-1 text-[11px]"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select><input name="description" placeholder="Açıklama" className="input !py-1 text-[12px]" /><input name="amount" placeholder="Tutar" className="input !py-1 text-end text-[12px]" /><button className="btn-gold !py-1 text-[11px]">Ekle</button></form>}
          </div>
          <p className="mt-3 text-end text-[13px]">Toplam <b className="tabular-nums">{N0((openCco.fin_commitment_co_lines ?? []).reduce((a: number, l: any) => a + Number(l.amount), 0))}</b> {openCco.po?.currency}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            {openCco.status === 'draft' && <form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="pending" /><button className="btn-gold">Onaya gönder</button></form>}
            {openCco.status === 'pending' && <><form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold" disabled={openCco.created_by === user.id} title={openCco.created_by === user.id ? 'Hazırlayan onaylayamaz' : ''}>Onayla</button></form><form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="rejected" /><button className="btn-danger">Reddet</button></form></>}
            {['pending', 'rejected'].includes(openCco.status) && <form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="draft" /><button className="btn-ghost">Taslağa al</button></form>}
            {!['approved', 'void'].includes(openCco.status) && <form action={setCcoStatus}><input type="hidden" name="id" value={openCco.id} /><input type="hidden" name="to" value="void" /><button className="text-[12px] text-muted hover:text-danger">İptal et</button></form>}
          </div>
        </SidePanel>)}
    </div>
  );
}
