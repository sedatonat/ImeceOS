import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, balanceText, money, range } from '@/lib/accounting';
import { AccNav, NoAccess, RangeBar } from '../nav';

/** Büyük defter (hesap ekstresi): seçilen hesap ve alt hesapları, isteğe bağlı cari süzgeciyle; devir ve yürüyen bakiye. */
export default async function Defter({ searchParams: sp }: { searchParams: { hesap?: string; cari?: string; bas?: string; bit?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageHead title="Büyük defter" /><NoAccess /></div>;
  const { from, to } = range(sp);
  const [{ data: accounts }, { data: parties }] = await Promise.all([
    supabase.from('acc_accounts').select('code, name').order('code'),
    supabase.from('acc_parties').select('id, code, name').order('name'),
  ]);
  const code = sp.hesap?.trim() || null;
  const party = sp.cari || null;
  const { data: rows, error } = code || party ? await supabase.rpc('acc_ledger', { p_account: code, p_party: party, p_from: from, p_to: to }) : { data: null, error: null };
  const acc = (accounts ?? []).find((a: any) => a.code === code);
  const pName = (parties ?? []).find((p: any) => p.id === party)?.name;
  const list = (rows ?? []) as any[];
  const d = list.slice(1).reduce((a, r) => a + Number(r.debit), 0), c = list.slice(1).reduce((a, r) => a + Number(r.credit), 0);
  return (
    <div>
      <PageHead title={acc ? `${acc.code} · ${acc.name}` : pName ?? 'Büyük defter'} kicker="Muhasebe · hesap ekstresi" sub="Ana hesap kodu (ör. 102) yazılırsa alt hesapları (102.01, 102.02 …) birlikte gelir. Bakiye: B borç, A alacak." />
      <AccNav at="/app/accounting/ledger" />
      <div className="space-y-3 p-4 sm:p-6">
        <RangeBar from={from} to={to}>
          <label className="text-[11px] text-muted">Hesap
            <input name="hesap" list="acc-codes" defaultValue={code ?? ''} className="input !w-44" placeholder="ör. 320" />
            <datalist id="acc-codes">{(accounts ?? []).map((a: any) => <option key={a.code} value={a.code}>{a.name}</option>)}</datalist>
          </label>
          <label className="text-[11px] text-muted">Cari<select name="cari" defaultValue={party ?? ''} className="input !w-56"><option value="">—</option>{(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
        </RangeBar>
        {error && <p className="text-sm text-danger">Defter okunamadı: {error.message}</p>}
        {!code && !party ? <Empty title="Hesap ya da cari seçin" text="Mizandan bir hesaba tıklayarak da gelebilirsiniz." /> : (
          <div className="card overflow-x-auto">
            <table className="tbl min-w-full">
              <thead><tr><th>Tarih</th><th>Fiş</th><th>Hesap</th><th>Cari</th><th>Açıklama</th><th className="text-end">Borç</th><th className="text-end">Alacak</th><th className="text-end">Bakiye</th></tr></thead>
              <tbody>{list.map((r, i) => (
                <tr key={i} className={i === 0 ? 'bg-surface-2/40 font-medium' : ''}>
                  <td className="whitespace-nowrap">{fmtDate(r.entry_date)}</td>
                  <td>{r.journal_id ? <Link href={`/app/accounting/entries/${r.journal_id}`} className="code text-gold">{r.number}</Link> : ''}</td>
                  <td className="code">{r.account_code ?? ''}</td><td>{r.party_name ?? ''}</td>
                  <td className="max-w-[360px] truncate">{r.description}</td>
                  <td className="text-end tabular-nums">{money(r.debit, true)}</td><td className="text-end tabular-nums">{money(r.credit, true)}</td>
                  <td className="text-end tabular-nums">{balanceText(Number(r.balance))}</td>
                </tr>))}</tbody>
              {list.length > 0 && <tfoot><tr className="font-semibold"><td colSpan={5}>Aralık toplamı</td><td className="text-end tabular-nums">{money(d)}</td><td className="text-end tabular-nums">{money(c)}</td><td className="text-end tabular-nums">{balanceText(Number(list.at(-1).balance))}</td></tr></tfoot>}
            </table>
          </div>)}
      </div>
    </div>
  );
}
