import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill, Props, SidePanel, StatusTabs } from '@/components/ui';
import { CAL_STATE, QC, TEST_RESULT, TEST_TYPE, addDays, today } from '@/lib/qaqc';
import { Empty, F, Flash, Head, LocSelect, NotInstalled, VendorSelect, lookups } from '../ui';
import { createTest, recordTest } from '../actions';

export const dynamic = 'force-dynamic';

/** Test kayıt defteri: numune → beklenen sonuç tarihi (küp 7/28) → sonuç (sınırdan otomatik uygun / değil) → başarısızsa NCR. Kalibrasyonu geçmiş cihaz seçilemez. */
export default async function Tests({ searchParams: sp }: { searchParams: { tab?: string; id?: string; new?: string; ok?: string; err?: string; warn?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [{ data }, { data: ins }] = await Promise.all([
    supabase.from('qc_tests').select('*').order('due_on', { ascending: false }).limit(1500),
    supabase.from('qc_instrument_status').select('id, code, name, cal_due, cal_state').order('code'),
  ]);
  const rows = data ?? [], t = today();
  const tf: Record<string, (x: any) => boolean> = { due: (x) => x.result === 'PENDING' && x.due_on && x.due_on <= addDays(t, 2), pending: (x) => x.result === 'PENDING', fail: (x) => x.result === 'FAIL', all: () => true };
  const tab = sp.tab && tf[sp.tab] ? sp.tab : 'pending';
  const list = rows.filter(tf[tab]).sort((a: any, b: any) => (tab === 'all' ? 0 : String(a.due_on).localeCompare(String(b.due_on))));
  const cur = rows.find((x: any) => x.id === sp.id);
  const ok = (ins ?? []).filter((i: any) => ['VALID', 'EXPIRING'].includes(i.cal_state));
  // küp dayanımı eğrisi: lokasyon başına 7 / 28 gün
  const cubes = rows.filter((x: any) => ['CUBE7', 'CUBE28'].includes(x.test_type) && x.result_value != null);
  const passRate = rows.filter((x: any) => x.result !== 'PENDING').length ? Math.round((rows.filter((x: any) => x.result === 'PASS').length / rows.filter((x: any) => x.result !== 'PENDING').length) * 100) : null;
  const href = (o: Record<string, string | undefined>) => `${QC}/tests?${new URLSearchParams(Object.entries({ tab, ...o }).filter(([, v]) => v) as [string, string][])}`;
  return (
    <div className="min-w-0">
      <Head kicker="test · laboratuvar" title="Testler"
        sub="Beton küpü 7 ve 28 gün, slump, dolgu sıkışma, NDT, basınç testi, izolasyon direnci. Küp seti açınca 7 ve 28 günlük sonuç tarihleri kendiliğinden oluşur. Sonuç değeri girilince şartname sınırına göre uygun / değil hesaplanır; kalibrasyonu geçmiş cihazla sonuç alınmaz.">
        <Link href={href({ new: '1' })} className="btn-gold">Numune / test aç</Link>
      </Head>
      <Flash sp={sp} />
      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="card p-4"><p className="text-[12px] text-muted">2 gün içinde sonuç</p><p className="text-[24px] font-semibold tabular-nums">{rows.filter(tf.due).length}</p></div>
          <div className="card p-4"><p className="text-[12px] text-muted">Bekleyen</p><p className="text-[24px] font-semibold tabular-nums">{rows.filter(tf.pending).length}</p></div>
          <div className="card p-4"><p className="text-[12px] text-muted">Başarısız</p><p className="text-[24px] font-semibold tabular-nums text-danger">{rows.filter(tf.fail).length}</p></div>
          <div className="card p-4"><p className="text-[12px] text-muted">Uygunluk oranı</p><p className="text-[24px] font-semibold tabular-nums">{passRate === null ? '—' : `%${passRate}`}</p></div>
        </div>
        <StatusTabs tabs={[['due', '2 gün içinde'], ['pending', 'Bekleyen'], ['fail', 'Başarısız'], ['all', 'Tümü']].map(([k, l]) => ({ k, l, n: rows.filter(tf[k]).length, tone: k === 'fail' ? 'danger' as const : undefined }))} cur={tab} href={(k) => href({ tab: k })} />
        {list.length ? (
          <div className="card overflow-x-auto"><table className="tbl min-w-[900px]">
            <thead><tr><th>No</th><th>Test</th><th>Numune</th><th>Lokasyon</th><th>Alındı</th><th>Sonuç günü</th><th className="num">Şart</th><th className="num">Değer</th><th>Sonuç</th></tr></thead>
            <tbody>{list.map((x: any) => (
              <tr key={x.id}>
                <td><Link href={href({ id: x.id })} scroll={false} className="code hover:text-gold">{x.number}</Link></td>
                <td><Link href={href({ id: x.id })} scroll={false} className="hover:text-gold">{x.title ?? TEST_TYPE[x.test_type]?.l}</Link><span className="block text-[11px] text-muted">{TEST_TYPE[x.test_type]?.l}{x.lab_vendor_id ? ` · ${L.vn[x.lab_vendor_id]}` : ''}</span></td>
                <td className="text-[12px]">{x.sample_ref}</td>
                <td className="text-[12px]">{L.loc[x.location_id]?.code ?? x.location_text ?? '—'}</td>
                <td className="text-[12px] tabular-nums">{x.sampled_on}</td>
                <td className={`text-[12px] tabular-nums ${x.result === 'PENDING' && x.due_on && x.due_on < t ? 'text-danger' : x.result === 'PENDING' && x.due_on === t ? 'text-gold font-semibold' : ''}`}>{x.due_on}</td>
                <td className="num text-[12px]">{x.spec_min != null ? `≥ ${Number(x.spec_min)}` : ''}{x.spec_max != null ? ` ≤ ${Number(x.spec_max)}` : ''} {x.unit}</td>
                <td className="num font-semibold">{x.result_value != null ? Number(x.result_value) : '—'}</td>
                <td><Pill tone={TEST_RESULT[x.result]?.tone}>{TEST_RESULT[x.result]?.l}</Pill>{x.ncr_id && <Link href={`/app/site/ncr/${x.ncr_id}`} className="ms-1 text-[11px] text-danger">NCR</Link>}</td>
              </tr>))}</tbody></table></div>) : <Empty t="Bu sekmede test yok" />}
        {cubes.length > 0 && (
          <div className="card p-4"><p className="font-semibold">Küp dayanımı (MPa)</p>
            <div className="mt-3 space-y-2">{cubes.map((x: any) => { const w = Math.min(100, (Number(x.result_value) / 50) * 100), m = (Number(x.spec_min ?? 0) / 50) * 100; return (
              <div key={x.id} className="grid grid-cols-[150px_1fr_60px] items-center gap-2 text-[12px]"><span className="truncate">{x.sample_ref} · {x.test_type === 'CUBE7' ? '7 g' : '28 g'}</span>
                <div className="relative h-3 rounded-full bg-surface-2"><div className={`h-3 rounded-full ${x.result === 'FAIL' ? 'bg-danger' : 'bg-ok/70'}`} style={{ width: `${w}%` }} /><div className="absolute top-[-3px] h-[18px] w-0.5 bg-ink/60" style={{ left: `${m}%` }} title={`şart ${x.spec_min}`} /></div>
                <span className="text-end tabular-nums">{Number(x.result_value)}</span></div>); })}</div>
            <p className="mt-2 text-[11px] text-muted">Dikey çizgi şartname alt sınırı.</p></div>)}
      </div>

      {sp.new && (
        <SidePanel title="Numune / test aç" close={href({ new: undefined })}>
          <form action={createTest} className="space-y-3">
            <F l="Test türü"><select name="test_type" className="input"><option value="CUBESET">Küp seti · 7 + 28 gün</option>{Object.entries(TEST_TYPE).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</select></F>
            <div className="grid grid-cols-2 gap-2">
              <F l="Numune / döküm no"><input name="sample_ref" className="input" placeholder="DÖK-104" /></F>
              <F l="Numune tarihi"><DateField name="sampled_on" defaultValue={t} className="input" /></F>
              <F l="Sonuç tarihi (küp hariç)"><DateField name="due_on" className="input" /></F>
              <F l="WPS"><input name="wps_code" className="input" /></F>
              <F l="Şart alt sınır"><input name="spec_min" inputMode="decimal" className="input" placeholder="küp: 37" /></F>
              <F l="Şart üst sınır"><input name="spec_max" inputMode="decimal" className="input" /></F>
            </div>
            <F l="Şart metni"><input name="spec_text" className="input" placeholder="C30/37 · fck,küp ≥ 37 MPa" /></F>
            <F l="Lokasyon"><LocSelect locations={L.locations} projects={L.projects} /></F>
            <F l="Proje"><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
            <F l="Laboratuvar"><VendorSelect vendors={L.vendors} name="lab_vendor_id" types={['service']} /></F>
            <button className="btn-gold w-full">Aç</button>
            <p className="text-[11px] text-muted">Küp setinde 7 günlük alt sınır 28 günlüğün %65'i olarak önerilir.</p>
          </form>
        </SidePanel>)}

      {cur && (
        <SidePanel title={<><span className="code me-2">{cur.number}</span>{cur.title ?? TEST_TYPE[cur.test_type]?.l}</>} sub={`${cur.sample_ref ?? ''} · numune ${cur.sampled_on ?? '—'} · sonuç günü ${cur.due_on ?? '—'}`} close={href({ id: undefined })}>
          <div className="space-y-4">
            <form action={recordTest.bind(null, cur.id)} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <F l={`Sonuç değeri ${cur.unit ? `(${cur.unit})` : ''}`}><input name="result_value" defaultValue={cur.result_value ?? ''} inputMode="decimal" className="input text-[18px]" /></F>
                <F l="Test tarihi"><DateField name="tested_on" defaultValue={cur.tested_on ?? t} className="input" /></F>
                <F l="Ölçüm cihazı"><select name="instrument_id" defaultValue={cur.instrument_id ?? ''} className="input"><option value="">—</option>{ok.map((i: any) => <option key={i.id} value={i.id}>{i.code} · {i.name} ({CAL_STATE[i.cal_state].l}, {i.cal_due})</option>)}</select></F>
                <F l="Rapor no"><input name="report_no" defaultValue={cur.report_no ?? ''} className="input" /></F>
              </div>
              <F l="Değersiz sonuç (NDT, loop)"><select name="result" defaultValue="" className="input"><option value="">— değerden hesapla —</option><option value="PASS">Uygun</option><option value="FAIL">Uygun değil</option></select></F>
              <F l="Not"><textarea name="note" defaultValue={cur.note ?? ''} rows={2} className="input" /></F>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="open_ncr" defaultChecked className="h-4 w-4" /> Uygun değilse NCR aç</label>
              <button className="btn-gold w-full">Sonucu kaydet</button>
              <p className="text-[11px] text-muted">Listede yalnız kalibrasyonu geçerli cihazlar var; veritabanı da geçersiz cihazla sonucu reddeder.</p>
            </form>
            <Props rows={[['Tür', TEST_TYPE[cur.test_type]?.l], ['Şart', cur.spec_text], ['Sınır', `${cur.spec_min ?? '—'} / ${cur.spec_max ?? '—'} ${cur.unit ?? ''}`], ['Sonuç', TEST_RESULT[cur.result]?.l], ['Lab', L.vn[cur.lab_vendor_id]], ['Lokasyon', L.loc[cur.location_id]?.code ?? cur.location_text], ['WPS', cur.wps_code], ['NCR', cur.ncr_id ? <Link href={`/app/site/ncr/${cur.ncr_id}`} className="text-danger">aç</Link> : null]]} />
          </div>
        </SidePanel>)}
    </div>
  );
}
