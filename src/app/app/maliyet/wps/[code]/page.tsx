import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Props, Section, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { under } from '@/lib/cost';
import { ctFromPo, ctName, loadCost, loadProjects, resolveCur, METHODS, rollup, STATUS_TR } from '@/lib/finance';
import { CostNav, N0, Nz, P0 } from '../../nav';

/** WPS kaynak dökümü: rapordaki her kolonun hangi kayıtlardan geldiği (Procore "budget detail" deseni). */
export default async function WpsDetail({ params, searchParams }: { params: { code: string }; searchParams: { p?: string; pb?: string; kur?: string } }) {
  const code = decodeURIComponent(params.code);
  const { supabase } = await requireActive();
  const { pid, project } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const d = await loadCost(supabase, pid, null, C.cur);
  const r = rollup(d).find((x) => x.code === code);
  const inNode = (w?: string | null) => !!w && (w === code || under(w, code));
  const [bl, bcl, pcol, ccol, dcs, inv, hk] = await Promise.all([
    supabase.from('budget_lines').select('id, wps_code, cost_code, cost_type, description, original_amount, approved_changes, currency').eq('project_id', pid).order('wps_code'),
    supabase.from('fin_budget_change_lines').select('wps_code, amount, note, fin_budget_changes!inner(number, title, status, project_id)').eq('fin_budget_changes.project_id', pid),
    supabase.from('fin_prime_co_lines').select('wps_code, description, revenue_amount, cost_amount, fin_prime_cos!inner(id, number, title, status, project_id)').eq('fin_prime_cos.project_id', pid),
    supabase.from('fin_commitment_co_lines').select('wps_code, description, amount, fin_commitment_cos!inner(id, number, title, status, project_id, po(number, title))').eq('fin_commitment_cos.project_id', pid),
    supabase.from('fin_direct_costs').select('id, number, cost_date, wps_code, dc_type, description, amount, currency, status').eq('project_id', pid).order('cost_date', { ascending: false }),
    supabase.from('invoice_lines').select('qty, unit_price, wps_code, po_line_id, invoices!inner(id, invoice_no, invoice_date, status, currency, project_id)').eq('invoices.project_id', pid),
    supabase.from('v_hakedis_lines').select('hakedis_id, po_id, period_no, cum_qty, unit_price, wps_code, description').in('po_id', Array.from(new Set(d.poLines.map((l: any) => l.po_id))).concat(['00000000-0000-0000-0000-000000000000'])),
  ]);
  const pol = d.poLines.filter((l: any) => inNode(l.wps_code));
  const lineWps = new Map(d.poLines.map((l: any) => [l.id, l.wps_code]));
  const fc = d.fc.get(code);
  const q = `?p=${pid}`;
  const T = ({ cols, rows, empty }: { cols: string[]; rows: React.ReactNode[][]; empty: string }) => rows.length
    ? <table className="tbl min-w-full"><thead><tr>{cols.map((c, i) => <th key={i} className={/Tutar|Bütçe|Gelir|Maliyet|Değişiklik/.test(c) ? 'text-end' : ''}>{c}</th>)}</tr></thead><tbody>{rows.map((rr, i) => <tr key={i}>{rr.map((c, j) => <td key={j} className={typeof c === 'number' ? 'text-end tabular-nums' : ''}>{typeof c === 'number' ? N0(c) : c}</td>)}</tr>)}</tbody></table>
    : <p className="p-4 text-[12px] text-muted">{empty}</p>;
  return (
    <div>
      <PageHead title={`${code} · ${d.name.get(code) ?? 'WPS'}`} back={{ href: `/app/maliyet${q}`, label: 'Maliyet raporu' }} kicker={project ? `${project.job_no} · ${project.name}` : undefined}>
        <a href={`/app/maliyet/tahmin${q}#w-${code}`} className="btn-ghost">Tahmini düzenle</a>
      </PageHead>
      <CostNav at="/app/maliyet" p={pid} pb={C.pb} kur={C.kur} />
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <Section title="Bütçe satırları (A)" pad={false}><T cols={['WPS', 'Maliyet kodu', 'Tür', 'Açıklama', 'Bütçe', 'PB']} empty="Bütçe satırı yok." rows={(bl.data ?? []).filter((b) => inNode(b.wps_code)).map((b) => [<span key="c" className="code">{b.wps_code}</span>, b.cost_code ?? '—', ctName(b.cost_type), b.description ?? '—', Number(b.original_amount) * d.rate(b.currency), d.cur])} /></Section>
          <Section title="Bütçe değişiklikleri (B, E)" pad={false}><T cols={['No', 'Başlık', 'WPS', 'Durum', 'Değişiklik']} empty="Bütçe değişikliği yok." rows={((bcl.data ?? []) as any[]).filter((l) => inNode(l.wps_code)).map((l) => [<span key="n" className="code">{l.fin_budget_changes.number}</span>, l.fin_budget_changes.title, <span key="w" className="code">{l.wps_code}</span>, <StatusPill key="s" s={l.fin_budget_changes.status} label={STATUS_TR[l.fin_budget_changes.status]} />, Number(l.amount)])} /></Section>
          <Section title="İşveren değişiklikleri · PCO (C, E)" pad={false}><T cols={['No', 'Başlık', 'WPS', 'Durum', 'Gelir', 'Maliyet']} empty="İşveren değişikliği yok." rows={((pcol.data ?? []) as any[]).filter((l) => inNode(l.wps_code)).map((l) => [<Link key="n" href={`/app/maliyet/sozlesmeler${q}&co=${l.fin_prime_cos.id}`} className="code text-gold">{l.fin_prime_cos.number}</Link>, l.description ?? l.fin_prime_cos.title, <span key="w" className="code">{l.wps_code}</span>, <StatusPill key="s" s={l.fin_prime_cos.status} label={STATUS_TR[l.fin_prime_cos.status]} />, Number(l.revenue_amount), Number(l.cost_amount)])} /></Section>
          <Section title="Taahhütler: sipariş ve sözleşme satırları (G, I)" pad={false}><T cols={['Sipariş', 'Başlık', 'WPS', 'Tür', 'Durum', 'Tutar']} empty="Taahhüt yok." rows={pol.map((l: any) => [<Link key="n" href={`/app/siparisler/${l.po_id}`} className="code text-gold">{l.po?.number ?? 'PO'}</Link>, l.po?.title, <span key="w" className="code">{l.wps_code}</span>, ctName(ctFromPo(l.po?.po_type, l.cost_type)), <StatusPill key="s" s={l.po?.status} />, Number(l.qty) * Number(l.unit_price) * d.rate(l.po?.currency)])} /></Section>
          <Section title="Taahhüt değişiklikleri · CCO (G, I)" pad={false}><T cols={['No', 'Sözleşme', 'WPS', 'Durum', 'Tutar']} empty="Taahhüt değişikliği yok." rows={((ccol.data ?? []) as any[]).filter((l) => inNode(l.wps_code)).map((l) => [<Link key="n" href={`/app/maliyet/sozlesmeler${q}&sekme=taahhut&cco=${l.fin_commitment_cos.id}`} className="code text-gold">{l.fin_commitment_cos.number}</Link>, `${l.fin_commitment_cos.po?.number ?? ''} · ${l.description ?? l.fin_commitment_cos.title}`, <span key="w" className="code">{l.wps_code}</span>, <StatusPill key="s" s={l.fin_commitment_cos.status} label={STATUS_TR[l.fin_commitment_cos.status]} />, Number(l.amount)])} /></Section>
          <Section title="Gerçekleşen: faturalar ve hakedişler (K)" pad={false}>
            <T cols={['Belge', 'Tarih', 'WPS', 'Durum', 'Tutar']} empty="Fatura yok." rows={((inv.data ?? []) as any[]).filter((l) => inNode(l.wps_code ?? lineWps.get(l.po_line_id))).map((l) => [<Link key="n" href={`/app/maliyet/faturalar/${l.invoices.id}`} className="code text-gold">{l.invoices.invoice_no}</Link>, fmtDate(l.invoices.invoice_date), <span key="w" className="code">{l.wps_code ?? lineWps.get(l.po_line_id)}</span>, <StatusPill key="s" s={l.invoices.status} />, Number(l.qty) * Number(l.unit_price) * d.rate(l.invoices.currency)])} />
            <T cols={['Hakediş', 'Kalem', 'WPS', 'Kümülatif miktar', 'Tutar']} empty="Hakediş kalemi yok." rows={((hk.data ?? []) as any[]).filter((l) => inNode(l.wps_code) && Number(l.cum_qty)).map((l) => [<Link key="n" href={`/app/maliyet/hakedis/${l.hakedis_id}`} className="code text-gold">#{l.period_no}</Link>, l.description, <span key="w" className="code">{l.wps_code}</span>, Number(l.cum_qty).toLocaleString('tr-TR'), Number(l.cum_qty) * Number(l.unit_price)])} />
          </Section>
          <Section title="Doğrudan maliyet (H)" pad={false}><T cols={['No', 'Tarih', 'Tür', 'Açıklama', 'Durum', 'Tutar']} empty="Doğrudan maliyet yok." rows={(dcs.data ?? []).filter((x) => inNode(x.wps_code)).map((x) => [<span key="n" className="code">{x.number}</span>, fmtDate(x.cost_date), x.dc_type, x.description, <StatusPill key="s" s={x.status} label={STATUS_TR[x.status]} />, Number(x.amount) * d.rate(x.currency)])} /></Section>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          {r ? <Props title={`Özet (${d.cur})`} rows={[
            ['Orijinal', N0(r.ob)], ['Değişiklik', Nz(r.bc + r.aco)], ['Revize bütçe', <b key="rb">{N0(r.rb)}</b>], ['Bekleyen', Nz(r.pbc)], ['Öngörülen bütçe', <b key="pb">{N0(r.pb)}</b>],
            ['Taahhüt', N0(r.com)], ['Doğrudan', Nz(r.dc)], ['Bekleyen maliyet', Nz(r.pcc)], ['Öngörülen maliyet', <b key="pc">{N0(r.pc)}</b>],
            ['Gerçekleşen', N0(r.act)], ['FTC', N0(r.ftc)], ['EAC', <b key="e">{N0(r.eac)}</b>], ['Fazla / eksik', <b key="o" className={r.over < -0.5 ? 'text-danger' : 'text-ok'}>{N0(r.over)}</b>],
            ['Tamamlanma', P0(r.eac ? r.act / r.eac : null)],
          ]} /> : <div className="card"><Empty compact title="Bu WPS'te tutar yok" /></div>}
          <Props title="Tahmin" rows={[['Yöntem', METHODS.find((m) => m[0] === (fc?.method ?? 'auto'))?.[1] ?? 'Otomatik'], ['Fiziki %', fc?.pct_complete ?? '—'], ['Elle tutar', fc?.manual_value ? N0(Number(fc.manual_value)) : '—'], ['Dağılım', fc ? `${fc.start_month ?? '—'} → ${fc.end_month ?? '—'} · ${fc.curve}` : '—'], ['Gerekçe', fc?.note ?? '—']]} />
        </aside>
      </div>
    </div>
  );
}
