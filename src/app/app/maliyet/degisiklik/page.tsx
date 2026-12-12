import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Pill, Section, StatusPill, StatusTabs } from '@/components/ui';
import { noticeState } from '@/lib/schedule';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { CE_TYPE_TR, COST_TYPES, loadProjects, ORIGIN_TR, SCOPE_TR, STATUS_TR } from '@/lib/finance';
import { CostNav, Help, N0, Nz, ProjectBar } from '../nav';
import { createChangeEvent } from '../fin-actions';

/** Değişiklik olayları (Procore Change Events): kapsamı etkileyen her olay tek kayıtta; işveren (PCO) ve taşeron (CCO) tarafı buradan üretilir. */
export default async function Degisiklik({ searchParams }: { searchParams: { p?: string; durum?: string; yeni?: string; q?: string; bild?: string } }) {
  const { supabase } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const [{ data: evs }, { data: wps }, { data: pos }] = await Promise.all([
    supabase.from('fin_change_events').select('*, fin_change_event_lines(rom_cost, rom_revenue), fin_prime_cos(id, status, fin_prime_co_lines(revenue_amount, cost_amount)), fin_commitment_cos(id, status, fin_commitment_co_lines(amount))').eq('project_id', pid).order('created_at', { ascending: false }),
    supabase.from('wps_nodes').select('code, name').order('code'),
    supabase.from('po').select('id, number, title, status').eq('project_id', pid).in('status', ['approved', 'closed']).order('number'),
  ]);
  const durum = searchParams.durum ?? 'open';
  const qq = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  // Bildirim süresi (FIDIC 20.2.1): farkına varılan günden itibaren varsayılan 28 gün. Yaklaşan (7 gün) ve geçen kırmızı.
  const today = new Date().toISOString().slice(0, 10);
  const ns = (e: any) => noticeState(e.aware_date, e.notice_days, e.notice_date, today);
  const urgent = (e: any) => e.status === 'open' && ['late', 'soon'].includes(ns(e).state);
  const list = (evs ?? []).filter((e) => (durum === 'all' || e.status === durum) && (!qq || `${e.number} ${e.title} ${e.origin_ref ?? ''}`.toLocaleLowerCase('tr-TR').includes(qq)) && (!searchParams.bild || urgent(e)));
  const nUrgent = (evs ?? []).filter(urgent).length;
  const base = `/app/maliyet/degisiklik?p=${pid}&durum=${durum}${searchParams.q ? `&q=${encodeURIComponent(searchParams.q)}` : ''}`;
  const NoticeCell = ({ e }: { e: any }) => {
    const n = ns(e);
    if (n.state === 'none') return <span className="text-[12px] text-muted">—</span>;
    if (n.state === 'given') return <Pill tone="ok" dot={false}>bildirildi {fmtDate(e.notice_date)}</Pill>;
    if (n.state === 'given_late') return <Pill tone="warn" dot={false}>geç bildirildi {fmtDate(e.notice_date)}</Pill>;
    if (n.state === 'late') return <Pill tone="danger">{-n.left!} gün geçti · {fmtDate(n.due)}</Pill>;
    return <span className={n.state === 'soon' ? 'text-[12px] font-semibold text-danger' : 'text-[12px] text-muted'}>{fmtDate(n.due)} · {n.left} gün</span>;
  };
  const cnt = (s: string) => (evs ?? []).filter((e) => e.status === s).length;
  const sum = (xs: any[], k: string) => xs.reduce((a, x) => a + Number(x[k] ?? 0), 0);
  const apprRev = (e: any) => (e.fin_prime_cos ?? []).filter((c: any) => c.status === 'approved').reduce((a: number, c: any) => a + sum(c.fin_prime_co_lines ?? [], 'revenue_amount'), 0);
  const apprCost = (e: any) => (e.fin_commitment_cos ?? []).filter((c: any) => c.status === 'approved').reduce((a: number, c: any) => a + sum(c.fin_commitment_co_lines ?? [], 'amount'), 0);
  return (
    <div>
      <PageHead title="Değişiklik yönetimi" kicker="Değişiklik olayı (CE) → işveren değişikliği (PCO) · taşeron değişikliği (CCO) · bütçe değişikliği (BCH)">
        <a href={`/app/maliyet/degisiklik?p=${pid}&yeni=1`} className="btn-gold">Yeni olay</a>
      </PageHead>
      <CostNav at="/app/maliyet/degisiklik" p={pid} />
      <div className="space-y-4 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} keep={{ durum }}><input name="q" defaultValue={searchParams.q ?? ''} placeholder="Ara: no, başlık, referans" className="input !w-60" /></ProjectBar>
        {searchParams.yeni && (
          <Section title="Yeni değişiklik olayı" sub="Kaynak (RFI, saha talimatı, NCR…), kapsam ve kaba tahmin (ROM). Satırlar sonradan da eklenir.">
            <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
            <form action={createChangeEvent} className="space-y-3">
              <input type="hidden" name="project_id" value={pid} />
              <div className="grid gap-2 sm:grid-cols-6">
                <input name="title" required placeholder="Başlık *" className="input sm:col-span-3" />
                <select name="origin" className="input">{Object.entries(ORIGIN_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <input name="origin_ref" placeholder="Referans (ANA-RFI-000012)" className="input" />
                <select name="scope" defaultValue="tbd" className="input">{Object.entries(SCOPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <select name="ce_type" className="input sm:col-span-2">{Object.entries(CE_TYPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <input name="description" placeholder="Açıklama" className="input sm:col-span-4" />
              </div>
              <div className="grid gap-1.5">
                <div className="hidden grid-cols-[120px_100px_2fr_1.4fr_1fr_1fr] gap-1.5 text-[10px] uppercase tracking-[0.1em] text-muted sm:grid"><span>WPS</span><span>Tür</span><span>Açıklama</span><span>Sözleşme / sipariş</span><span className="text-end">ROM maliyet</span><span className="text-end">ROM gelir</span></div>
                {Array.from({ length: 4 }).map((_, i) => <div key={i} className="grid grid-cols-2 gap-1.5 sm:grid-cols-[120px_100px_2fr_1.4fr_1fr_1fr]">
                  <input name={`wps_code_${i}`} list="wps" placeholder="WPS" className="input !py-1.5 font-mono text-[12px]" />
                  <select name={`cost_type_${i}`} className="input !py-1.5"><option value="">Tür</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select>
                  <input name={`description_${i}`} placeholder="Açıklama" className="input !py-1.5" />
                  <select name={`po_id_${i}`} className="input !py-1.5"><option value="">— sözleşme yok —</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select>
                  <input name={`rom_cost_${i}`} placeholder="0" className="input !py-1.5 text-end" /><input name={`rom_revenue_${i}`} placeholder="0" className="input !py-1.5 text-end" />
                </div>)}
              </div>
              <div className="flex gap-2"><button className="btn-gold">Olayı aç</button><a href={`/app/maliyet/degisiklik?p=${pid}`} className="btn-ghost">Vazgeç</a></div>
            </form>
          </Section>)}
        {nUrgent > 0 && !searchParams.bild && <a href={`${base}&bild=1`} className="inline-flex items-center gap-1.5 rounded-full border border-danger/50 px-3 py-1 text-[12px] text-danger hover:bg-danger/10">Bildirim süresi yaklaşan / geçen · {nUrgent}</a>}
        <FilterChips chips={searchParams.bild ? [{ label: 'Yalnız bildirim süresi yaklaşan / geçen', href: base }] : []} />
        <StatusTabs cur={durum} href={(k) => `/app/maliyet/degisiklik?p=${pid}&durum=${k}`} tabs={[{ k: 'open', l: 'Açık', n: cnt('open'), tone: 'gold' }, { k: 'closed', l: 'Kapalı', n: cnt('closed'), tone: 'ok' }, { k: 'void', l: 'İptal', n: cnt('void') }, { k: 'all', l: 'Tümü', n: evs?.length }]} />
        <div className="card overflow-x-auto">
          <table className="tbl tbl-sticky min-w-full">
            <thead><tr><th>No</th><th>Başlık</th><th>Kaynak</th><th>Kapsam</th><th>Tip</th><th className="text-end">ROM maliyet</th><th className="text-end">ROM gelir</th><th className="text-end">Onaylı PCO</th><th className="text-end">Onaylı CCO</th><th className="text-end">Tahmini marj</th><th>Son bildirim</th><th className="text-end">Süre uz. (gün)</th><th>Durum</th><th>Açılış</th></tr></thead>
            <tbody>{list.map((e) => { const rc = sum(e.fin_change_event_lines ?? [], 'rom_cost'), rr = sum(e.fin_change_event_lines ?? [], 'rom_revenue'); return (
              <tr key={e.id} className={urgent(e) ? '[&>td:first-child]:border-s-2 [&>td:first-child]:border-s-danger' : ''}>
                <td><Link href={`/app/maliyet/degisiklik/${e.id}`} className="code text-gold hover:underline">{e.number}</Link></td>
                <td><Link href={`/app/maliyet/degisiklik/${e.id}`} className="hover:text-gold">{e.title}</Link>{e.origin_ref && <span className="ms-1 chip">{e.origin_ref}</span>}</td>
                <td className="text-[12px]">{ORIGIN_TR[e.origin]}</td>
                <td><StatusPill s={e.scope === 'out' ? 'open' : e.scope === 'in' ? 'draft' : 'pending'} label={SCOPE_TR[e.scope]} /></td>
                <td className="text-[12px] text-muted">{CE_TYPE_TR[e.ce_type]}</td>
                <td className="text-end tabular-nums">{Nz(rc)}</td><td className="text-end tabular-nums">{Nz(rr)}</td>
                <td className="text-end tabular-nums">{Nz(apprRev(e))}</td><td className="text-end tabular-nums">{Nz(apprCost(e))}</td>
                <td className={`text-end tabular-nums ${rr - rc < 0 ? 'text-danger' : ''}`}>{e.scope === 'out' ? N0(rr - rc) : '—'}</td>
                <td className="whitespace-nowrap">{e.status === 'open' || e.notice_date ? <NoticeCell e={e} /> : <span className="text-[12px] text-muted">—</span>}</td>
                <td className="text-end tabular-nums">{e.eot_days ? `${e.eot_days}${e.eot_granted_days != null ? ` / ${e.eot_granted_days}` : ''}` : '—'}</td>
                <td><StatusPill s={e.status} label={STATUS_TR[e.status]} /></td><td className="text-[12px] text-muted">{fmtDate(e.created_at)}</td>
              </tr>); })}</tbody>
          </table>
          {!list.length && <Empty title="Değişiklik olayı yok" text="Kapsamı, maliyeti ya da süreyi etkileyebilecek her durum (RFI cevabı, saha talimatı, tasarım revizyonu, NCR) burada açılır." action={<a href={`/app/maliyet/degisiklik?p=${pid}&yeni=1`} className="btn-gold">Olay aç</a>} />}
        </div>
        <Help>
          <p>Procore akışı: <b>olay</b> önce kaba tahminle (ROM) açılır. <b>Kapsam dışı</b> ise işverene <b>PCO</b> (gelir + bütçe) hazırlanır; işveren onaylayınca revize bütçe ve sözleşme büyür, gelir satırı hakediş planına (SOV) eklenir. Taşerona/tedarikçiye etkisi <b>CCO</b> ile taahhüde yazılır. <b>Kapsam içi</b> olay işverene gitmez; maliyeti yedek akçeden <b>BCH</b> ile karşılanır.</p>
          <p>Bekleyen PCO raporda "bekleyen bütçe değişikliği", bekleyen CCO "bekleyen maliyet değişikliği" kolonunda görünür; böylece EAC henüz imzalanmamış değişiklikleri de içerir.</p>
        </Help>
      </div>
    </div>
  );
}
