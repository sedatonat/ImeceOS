import DateField from '@/components/DateField';
import { Download } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { COST_TYPES, ctName, DC_TYPE_TR, loadProjects, STATUS_TR } from '@/lib/finance';
import { CostNav, Help, N0, ProjectBar } from '../nav';
import { importAccounting, importEquipmentCharges, saveDirectCost, setDirectCostStatus } from '../fin-actions';

/** Doğrudan maliyet (Procore Direct Costs): sözleşmesiz maliyet — bordro, masraf, kasa, iç kira, yevmiye düzeltmesi. */
export default async function Dogrudan({ searchParams }: { searchParams: { p?: string; durum?: string; tur?: string; mesaj?: string } }) {
  const { supabase, user } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const [{ data: all }, { data: wps }, { data: vendors }, { count: eqN }] = await Promise.all([
    supabase.from('fin_direct_costs').select('*, vendors(name)').eq('project_id', pid).order('cost_date', { ascending: false }).limit(500),
    supabase.from('wps_nodes').select('code, name').order('code'),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name').limit(500),
    supabase.from('eq_charges').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'POSTED'),
  ]);
  const durum = searchParams.durum ?? 'all';
  const list = (all ?? []).filter((d) => (durum === 'all' || d.status === durum) && (!searchParams.tur || d.dc_type === searchParams.tur));
  const cnt = (s: string) => (all ?? []).filter((d) => d.status === s).length;
  const tot = list.reduce((a, d) => a + (d.currency === 'TRY' ? Number(d.amount) : 0), 0);
  const imported = (all ?? []).filter((d) => d.source === 'equipment').length;
  return (
    <div>
      <PageHead title="Doğrudan maliyet" kicker="Sözleşmesiz maliyet · bordro, masraf, kasa, ekipman iç kirası, yevmiye düzeltmesi · WPS × maliyet türü">
        <form action={importEquipmentCharges}><input type="hidden" name="project_id" value={pid} /><button className="btn-ghost" title={`Equipment'ta kesinleşmiş ${eqN ?? 0} iç kira kaydı; ${imported} tanesi alındı`}><Download size={15} /> İç kirayı al ({Math.max((eqN ?? 0) - imported, 0)})</button></form>
      </PageHead>
      <CostNav at="/app/maliyet/dogrudan" p={pid} />
      <div className="space-y-4 p-4 sm:p-6">
        {searchParams.mesaj && <p className="card border-ok/40 p-3 text-[13px] text-ok">{searchParams.mesaj}</p>}
        <ProjectBar projects={projects} pid={pid} keep={{ durum }}>
          <select name="tur" defaultValue={searchParams.tur ?? ''} className="input !w-48"><option value="">Tüm türler</option>{Object.entries(DC_TYPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </ProjectBar>
        <Section title="Muhasebeden aktar (işçilik / bordro, yevmiye)" sub="İşçilik maliyeti muhasebeden gelir (C-15) · Excel'den kopyalayıp yapıştırın · aynı fiş no ikinci kez alınmaz">
          <form action={importAccounting} className="grid gap-2">
            <input type="hidden" name="project_id" value={pid} />
            <textarea name="rows" rows={5} className="input font-mono text-[12px]" placeholder={'tarih;fiş no;WPS;tür;açıklama;tutar;PB\n2026-10-31;MUH-2026-10-0412;01;LAB;Ekim şantiye bordrosu;935.000,00;TRY\n2026-10-31;MUH-2026-10-0413;03.01;LAB;Ekim kalıp ekibi (kendi personel);412.500,00;TRY'} />
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted"><button className="btn-gold">Aktar</button><span>Sütunlar sekme ya da noktalı virgülle ayrılır; tarih YYYY-AA-GG ya da GG.AA.YYYY; tür LAB ise bordro, diğerleri yevmiye düzeltmesi olarak alınır. Aktarılan satırlar muhasebede kesinleştiği için onaylı gelir.</span></div>
          </form>
        </Section>
        <Section title="Yeni doğrudan maliyet (elle)" sub="Masraf, kasa, diğer · işçilik elle girilmez · onaylanınca raporda H ve K kolonlarına düşer · kapalı döneme tarih verilemez">
          <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
          <form action={saveDirectCost} className="grid gap-2 sm:grid-cols-8">
            <input type="hidden" name="project_id" value={pid} />
            <DateField name="cost_date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" />
            <select name="dc_type" defaultValue="EXPENSE" className="input">{Object.entries(DC_TYPE_TR).filter(([k]) => k !== 'PAYROLL').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input name="wps_code" list="wps" required placeholder="WPS *" className="input font-mono" />
            <select name="cost_type" className="input"><option value="">Maliyet türü</option>{COST_TYPES.filter(([c]) => c !== 'LAB').map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select>
            <input name="description" required placeholder="Açıklama *" className="input sm:col-span-2" />
            <input name="amount" required placeholder="Tutar *" className="input text-end" />
            <input name="currency" defaultValue="TRY" className="input" />
            <select name="vendor_id" className="input sm:col-span-3"><option value="">Firma (isteğe bağlı)</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <button className="btn-gold sm:col-span-1">Kaydet</button>
          </form>
        </Section>
        <StatusTabs cur={durum} href={(k) => `/app/maliyet/dogrudan?p=${pid}&durum=${k}${searchParams.tur ? `&tur=${searchParams.tur}` : ''}`} tabs={[{ k: 'all', l: 'Tümü', n: all?.length }, { k: 'pending', l: 'Onay bekliyor', n: cnt('pending'), tone: 'warn' }, { k: 'approved', l: 'Onaylı', n: cnt('approved'), tone: 'ok' }, { k: 'rejected', l: 'Reddedildi', n: cnt('rejected'), tone: 'danger' }]} />
        <form action={setDirectCostStatus} className="card overflow-x-auto">
          <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-3 py-2 text-[12px]">
            <span className="text-muted">Seçilenleri:</span>
            <button name="to" value="approved" className="btn-gold !py-1 text-[12px]">Onayla</button>
            <button name="to" value="rejected" className="btn-danger !py-1 text-[12px]">Reddet</button>
            <span className="ms-auto text-muted">Listede TRY toplam <b className="tabular-nums text-ink">{N0(tot)}</b></span>
          </div>
          <table className="tbl tbl-sticky min-w-full"><thead><tr><th className="w-8"></th><th>No</th><th>Tarih</th><th>Tür</th><th>WPS</th><th>Maliyet türü</th><th>Açıklama</th><th>Firma</th><th className="text-end">Tutar</th><th>PB</th><th>Durum</th></tr></thead>
            <tbody>{list.map((d) => <tr key={d.id}>
              <td>{d.status === 'pending' && <input type="checkbox" name="ids" value={d.id} disabled={d.created_by === user.id} title={d.created_by === user.id ? 'Hazırlayan onaylayamaz' : ''} />}</td>
              <td className="code">{d.number}</td><td>{fmtDate(d.cost_date)}</td><td className="text-[12px]">{DC_TYPE_TR[d.dc_type]}{d.source === 'equipment' && <span className="ms-1 chip">EQ</span>}{d.source === 'accounting' && <span className="ms-1 chip" title={d.import_batch ?? ''}>MUH</span>}</td><td className="code">{d.wps_code}</td><td className="text-[12px]">{ctName(d.cost_type)}</td>
              <td>{d.description}</td><td className="text-[12px]">{(d as any).vendors?.name ?? '—'}</td><td className="text-end tabular-nums">{N0(Number(d.amount))}</td><td>{d.currency}</td><td><StatusPill s={d.status} label={STATUS_TR[d.status]} /></td></tr>)}</tbody></table>
          {!list.length && <Empty title="Doğrudan maliyet yok" text="Sözleşmeye bağlı olmayan maliyetleri buradan girin; Equipment iç kirasını tek tıkla alın." />}
        </form>
        <Help>
          <p><b>İşçilik</b> (bordro) maliyeti muhasebeden aktarılır, elle girilmez (C-15); her satır fiş numarasıyla izlenir ve aynı fiş ikinci kez alınamaz. Muhasebeye geri yevmiye aktarımı şimdilik yok.</p>
          <p>Procore'daki <b>Direct Costs</b> karşılığıdır: sipariş ya da sözleşmesi olmayan her maliyet (bordro, masraf fişi, kasa, ekipman iç kirası, muhasebe düzeltmesi). Onaylanana kadar raporda görünmez.</p>
          <p><b>İç kirayı al</b>: Makina Ekipman'da kesinleşmiş (POSTED) iç kira kayıtları WPS'iyle birlikte EQP maliyet türünde, onaylı olarak alınır; aynı kayıt ikinci kez alınmaz (C-06). Görevler ayrılığı: kaydı giren onaylayamaz (C-14).</p>
        </Help>
      </div>
    </div>
  );
}
