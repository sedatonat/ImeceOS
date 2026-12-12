import { PageHead } from '@/components/Shell';
import { Empty, Section, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { accPerms } from '@/lib/accounting';
import { AccNav, NoAccess } from '../nav';
import { openYear, setPeriod } from '../actions';

const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** Mali yıl ve aylık dönemler. Kapalı döneme fatura, hakediş, ödeme, tahsilat ve fiş yazılamaz. Yeniden açmak gerekçe ister. */
export default async function Donemler() {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.close) return <div><PageHead title="Dönemler" /><NoAccess /></div>;
  const [{ data: years }, { data: periods }] = await Promise.all([
    supabase.from('acc_fiscal_years').select('*').order('year', { ascending: false }),
    supabase.from('acc_periods').select('*').order('start_date'),
  ]);
  const next = Math.max(new Date().getFullYear(), ...(years ?? []).map((y: any) => y.year + 1));
  const Toggle = ({ table, row }: { table: 'year' | 'period'; row: any }) => row.status === 'open'
    ? (P.close ? <form action={setPeriod}><input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={row.id} /><input type="hidden" name="to" value="closed" /><button className="btn-ghost !py-1 text-[12px]">Kapat</button></form> : null)
    : (P.reopen ? <details><summary className="cursor-pointer text-[12px] text-muted hover:text-ink">Yeniden aç</summary>
      <form action={setPeriod} className="mt-1 flex gap-1"><input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={row.id} /><input type="hidden" name="to" value="open" />
        <input name="reason" required placeholder="Gerekçe" className="input !w-40 !py-1" /><button className="btn-danger !py-1 text-[12px]">Aç</button></form></details> : null);
  return (
    <div>
      <PageHead title="Mali yıl ve dönemler" kicker="Muhasebe · dönem kilidi"
        sub="Kapalı ayın tarihine fatura, hakediş, ödeme, işveren hakedişi, masraf, satış faturası, tahsilat ve fiş yazılamaz; o tarihteki kayıtlar değiştirilemez. Kapatmak 'Dönem kapat', yeniden açmak ayrı 'Dönem yeniden aç' yetkisi ve gerekçe ister.">
        {P.close && <form action={openYear}><input type="hidden" name="year" value={next} /><button className="btn-gold">{next} mali yılını aç</button></form>}
      </PageHead>
      <AccNav at="/app/muhasebe/donemler" />
      <div className="space-y-4 p-4 sm:p-6">
        {!(years ?? []).length && <Empty title="Mali yıl yok" text="İlk kayıtla yıl kendiliğinden açılır ya da başlıktaki düğmeyle açın." />}
        {(years ?? []).map((y: any) => (
          <Section key={y.id} title={`${y.year} mali yılı`} sub={`${fmtDate(y.start_date)} – ${fmtDate(y.end_date)}${y.reopen_reason ? ` · son açılış gerekçesi: ${y.reopen_reason}` : ''}`}
            action={<div className="flex items-center gap-2"><StatusPill s={y.status === 'open' ? 'approved' : 'closed'} label={y.status === 'open' ? 'Açık' : 'Kapalı'} /><Toggle table="year" row={y} /></div>} pad={false}>
            <table className="tbl min-w-full">
              <thead><tr><th>Dönem</th><th>Tarih</th><th>Durum</th><th>Son işlem</th><th /></tr></thead>
              <tbody>{(periods ?? []).filter((p: any) => p.fiscal_year_id === y.id).map((p: any) => (
                <tr key={p.id}>
                  <td className="font-medium">{String(p.period_no).padStart(2, '0')} · {AY[p.period_no - 1]}</td>
                  <td className="whitespace-nowrap">{fmtDate(p.start_date)} – {fmtDate(p.end_date)}</td>
                  <td><StatusPill s={p.status === 'open' ? 'approved' : 'closed'} label={p.status === 'open' ? 'Açık' : 'Kapalı'} /></td>
                  <td className="text-[12px] text-muted">{p.reopened_at && (!p.closed_at || p.reopened_at > p.closed_at) ? `Yeniden açıldı ${fmtDateTime(p.reopened_at)} · ${p.reopen_reason ?? ''}` : p.closed_at ? `Kapatıldı ${fmtDateTime(p.closed_at)}` : '—'}</td>
                  <td>{y.status === 'open' && <Toggle table="period" row={p} />}</td>
                </tr>))}</tbody>
            </table>
          </Section>))}
      </div>
    </div>
  );
}
