import { PageHead } from '@/components/Shell';
import { Empty, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, BUCKETS, money, range } from '@/lib/accounting';
import { AccNav, NoAccess, RangeBar } from '../nav';

const CLASS_TR: Record<string, string> = { '1': 'Dönen varlıklar', '2': 'Duran varlıklar', '3': 'Kısa vadeli yabancı kaynaklar', '4': 'Uzun vadeli yabancı kaynaklar', '5': 'Özkaynaklar' };

/** Bilanço (bitiş tarihine), gelir tablosu (aralık), yaşlandırma özeti. Tekdüzen sınıf / grup düzeyinde. */
export default async function Raporlar({ searchParams: sp }: { searchParams: { bas?: string; bit?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageHead title="Bilanço ve gelir tablosu" /><NoAccess /></div>;
  const { from, to } = range(sp);
  const [{ data: bs, error: e1 }, { data: is, error: e2 }, { data: aging }] = await Promise.all([
    supabase.rpc('acc_balance_sheet', { p_date: to }),
    supabase.rpc('acc_income_statement', { p_from: from, p_to: to }),
    supabase.from('v_acc_aging').select('side, bucket, open_amount, currency'),
  ]);
  const side = (s: string) => ((bs ?? []) as any[]).filter((r) => r.side === s);
  const total = (rows: any[]) => rows.reduce((a, r) => a + Number(r.amount), 0);
  const A = side('assets'), L = side('liabilities');
  const inc = (is ?? []) as any[];
  const net = total(inc);
  const agingRows = (aging ?? []) as any[];
  const cur = Array.from(new Set(agingRows.map((r) => r.currency))).sort();

  const Side = ({ title, rows }: { title: string; rows: any[] }) => (
    <Section title={title} pad={false}>
      <table className="tbl min-w-full"><tbody>
        {Array.from(new Set(rows.map((r) => r.class))).map((c) => {
          const g = rows.filter((r) => r.class === c);
          return [
            <tr key={c} className="bg-surface-2/40 font-semibold"><td colSpan={2}>{c} · {CLASS_TR[c]}</td><td className="text-end tabular-nums">{money(total(g))}</td></tr>,
            ...g.map((r) => <tr key={c + r.grp}><td className="code w-14 ps-6">{r.grp}</td><td>{r.grp_name}</td><td className="text-end tabular-nums">{money(r.amount)}</td></tr>),
          ];
        })}
      </tbody>
        <tfoot><tr className="border-t-2 border-border font-semibold"><td colSpan={2}>Toplam</td><td className="text-end tabular-nums">{money(total(rows))}</td></tr></tfoot></table>
      {!rows.length && <Empty compact title="Kayıt yok" />}
    </Section>
  );

  return (
    <div>
      <PageHead title="Bilanço ve gelir tablosu" kicker="Muhasebe · Tekdüzen grup düzeyi"
        sub={`Bilanço ${fmtDate(to)} itibarıyla; gelir tablosu ${fmtDate(from)} – ${fmtDate(to)}. Yıl sonu kapanış fişi yazılmadıkça dönem sonucu 59 satırında gösterilir.`} />
      <AccNav at="/app/accounting/reports" />
      <div className="space-y-4 p-4 sm:p-6">
        <RangeBar from={from} to={to} />
        {(e1 || e2) && <p className="text-sm text-danger">Rapor okunamadı: {(e1 ?? e2)!.message}</p>}
        <div className="grid gap-4 xl:grid-cols-2">
          <Side title="Aktif (varlıklar)" rows={A} />
          <Side title="Pasif (kaynaklar)" rows={L} />
        </div>
        {Math.abs(total(A) - total(L)) > 0.005 && <p className="text-sm text-danger">Aktif ve pasif eşit değil ({money(total(A) - total(L))}): kuruluş yöneticisine bildirin.</p>}

        <Section title="Gelir tablosu" sub="Artı: gelir · eksi: gider ve maliyet" pad={false}>
          <table className="tbl min-w-full"><tbody>
            {inc.map((r) => <tr key={r.grp}><td className="code w-14">{r.grp}</td><td>{r.grp_name}</td><td className={`text-end tabular-nums ${Number(r.amount) < 0 ? 'text-danger' : ''}`}>{money(r.amount)}</td></tr>)}
          </tbody>
            <tfoot><tr className="border-t-2 border-border font-semibold"><td colSpan={2}>{net >= 0 ? 'Dönem kârı' : 'Dönem zararı'}</td><td className={`text-end tabular-nums ${net < 0 ? 'text-danger' : 'text-ok'}`}>{money(net)}</td></tr></tfoot></table>
          {!inc.length && <Empty compact title="Bu aralıkta gelir / gider kaydı yok" />}
        </Section>

        <Section title="Yaşlandırma özeti" sub="Bugünkü açık kalemler, vadeye göre" pad={false}>
          <table className="tbl min-w-full"><thead><tr><th>Taraf</th><th>Para</th>{BUCKETS.map(([k, l]) => <th key={k} className="text-end">{l}</th>)}<th className="text-end">Toplam</th></tr></thead>
            <tbody>{['receivable', 'payable'].flatMap((s) => cur.map((c) => {
              const rows = agingRows.filter((r) => r.side === s && r.currency === c);
              if (!rows.length) return null;
              const v = (b: string) => rows.filter((r) => r.bucket === b).reduce((a, r) => a + Number(r.open_amount), 0);
              return <tr key={s + c}><td>{s === 'receivable' ? 'Alacak' : 'Borç'}</td><td>{c}</td>{BUCKETS.map(([k]) => <td key={k} className={`text-end tabular-nums ${k === '90+' && v(k) ? 'text-danger' : ''}`}>{money(v(k), true)}</td>)}<td className="text-end font-medium tabular-nums">{money(rows.reduce((a, r) => a + Number(r.open_amount), 0))}</td></tr>;
            }))}</tbody></table>
          {!agingRows.length && <Empty compact title="Açık kalem yok" />}
        </Section>
      </div>
    </div>
  );
}
