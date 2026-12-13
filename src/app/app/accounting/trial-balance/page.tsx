import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, money, range } from '@/lib/accounting';
import { AccNav, NoAccess, RangeBar } from '../nav';

/** Mizan: dönem başı bakiye, dönem hareketi, dönem sonu bakiye. Ana hesap ya da tüm hesaplar. */
export default async function Mizan({ searchParams: sp }: { searchParams: { bas?: string; bit?: string; seviye?: string; bos?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageHead title="Mizan" /><NoAccess /></div>;
  const { from, to } = range(sp);
  const level = sp.seviye === '2' ? 2 : 1;
  const { data, error } = await supabase.rpc('acc_trial_balance', { p_from: from, p_to: to, p_level: level });
  const rows = ((data ?? []) as any[]).filter((r) => sp.bos === '1' || Math.abs(Number(r.close_debit) - Number(r.close_credit)) > 0.005 || Number(r.debit) || Number(r.credit));
  const sum = (k: string) => rows.reduce((a, r) => a + Number(r[k]), 0);
  const cls = (code: string) => code[0];
  const T = ['open_debit', 'open_credit', 'debit', 'credit', 'close_debit', 'close_credit'].map(sum);
  return (
    <div>
      <PageHead title="Mizan" kicker={`Muhasebe · ${level === 1 ? 'ana hesap' : 'tüm hesaplar'}`}
        sub="Devir: başlangıç tarihinden önceki tüm kesin fişler. Hareket: aralıktaki borç ve alacak. Bakiye: devir + hareket. Dört sütunun toplamı her zaman birbirine eşittir; eşit değilse veritabanı fişi kabul etmemiş demektir.">
        <a href={`/app/accounting/entries/csv?bas=${from}&bit=${to}`} className="btn-ghost">Yevmiye CSV</a>
      </PageHead>
      <AccNav at="/app/accounting/trial-balance" />
      <div className="space-y-3 p-4 sm:p-6">
        <RangeBar from={from} to={to}>
          <select name="seviye" defaultValue={String(level)} className="input !w-40"><option value="1">Ana hesap (3 hane)</option><option value="2">Tüm hesaplar</option></select>
          <label className="flex items-center gap-1.5 text-[12px] text-muted"><input type="checkbox" name="bos" value="1" defaultChecked={sp.bos === '1'} /> Bakiyesizleri de göster</label>
        </RangeBar>
        {error && <p className="text-sm text-danger">Mizan okunamadı: {error.message}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead>
              <tr><th rowSpan={2}>Hesap</th><th rowSpan={2}>Ad</th><th colSpan={2} className="text-center">Devir</th><th colSpan={2} className="text-center">Hareket</th><th colSpan={2} className="text-center">Bakiye</th></tr>
              <tr><th className="text-end">Borç</th><th className="text-end">Alacak</th><th className="text-end">Borç</th><th className="text-end">Alacak</th><th className="text-end">Borç</th><th className="text-end">Alacak</th></tr>
            </thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.code} className={i > 0 && cls(rows[i - 1].code) !== cls(r.code) ? 'border-t-2 border-border' : ''}>
                <td><Link href={`/app/accounting/ledger?hesap=${encodeURIComponent(r.code)}&bas=${from}&bit=${to}`} className="code text-gold">{r.code}</Link></td>
                <td>{r.name}</td>
                {['open_debit', 'open_credit', 'debit', 'credit', 'close_debit', 'close_credit'].map((k) => <td key={k} className={`text-end tabular-nums ${k.startsWith('close') ? 'font-medium' : ''}`}>{money(r[k], true)}</td>)}
              </tr>))}</tbody>
            {rows.length > 0 && <tfoot><tr className="border-t-2 border-border font-semibold"><td colSpan={2}>Toplam</td>{T.map((v, i) => <td key={i} className="text-end tabular-nums">{money(v)}</td>)}</tr></tfoot>}
          </table>
          {!rows.length && <Empty compact title="Bu aralıkta hareket yok" />}
        </div>
        {rows.length > 0 && (Math.abs(T[2] - T[3]) > 0.005 || Math.abs(T[4] - T[5]) > 0.005) && <p className="text-sm text-danger">Toplamlar tutmuyor: kuruluş yöneticisine bildirin.</p>}
      </div>
    </div>
  );
}
