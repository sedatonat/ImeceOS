import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, money, RECEIPT_KIND_TR, todayIso } from '@/lib/accounting';
import { AccNav, NoAccess } from '../nav';
import { addReceipt, cancelReceipt } from '../actions';

/** Tahsilat: faturaya (kısmi olabilir), avans ya da hesaba. Fiş kendiliğinden düşer; iptal ters kayıt yazar. */
export default async function Tahsilat({ searchParams: sp }: { searchParams: { cari?: string; fatura?: string; durum?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.receipt) return <div><PageHead title="Tahsilat" /><NoAccess /></div>;
  const durum = sp.durum === 'cancelled' ? 'cancelled' : 'posted';
  const [{ data: rows, error }, { data: parties }, { data: open }, { data: cash }] = await Promise.all([
    supabase.from('acc_receipts').select('*, acc_parties(name), acc_sales_invoices(number), acc_cash_accounts(name)').eq('status', durum).order('received_on', { ascending: false }).limit(300),
    supabase.from('acc_parties').select('id, code, name').eq('is_active', true).order('name'),
    supabase.from('v_acc_aging').select('doc_id, ref, party_id, party_name, open_amount, currency, due_date').eq('side', 'receivable').order('due_date'),
    supabase.from('acc_cash_accounts').select('id, name, currency, is_default').eq('is_active', true).order('name'),
  ]);
  const inv = (open ?? []).filter((o: any) => !sp.cari || o.party_id === sp.cari);
  const pick = inv.find((o: any) => o.doc_id === sp.fatura);
  return (
    <div>
      <PageHead title="Tahsilat" kicker="Muhasebe · 102 / 120"
        sub="Faturaya bağlı tahsilat açık tutarı aşamaz; fatura tamamen tahsil edilince 'Tahsil edildi' olur, bağlı işveren hakedişi de kapanır. Avans tahsilatı 340'a yazılır." />
      <AccNav at="/app/accounting/collections" />
      <div className="space-y-4 p-4 sm:p-6">
        {P.receipt && (
          <Section title="Yeni tahsilat">
            {!(cash ?? []).length ? <Empty compact title="Önce banka / kasa hesabı açın" action={<Link href="/app/accounting/bank" className="btn-ghost">Banka ve kasa</Link>} /> : (
              <form action={addReceipt} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
                <Field label="Fatura" hint="Boşsa faturasız (avans ya da hesaba)">
                  <select name="sales_invoice_id" defaultValue={pick?.doc_id ?? ''} className="input"><option value="">— Faturasız —</option>
                    {inv.map((o: any) => <option key={o.doc_id} value={o.doc_id}>{o.ref} · {o.party_name} · açık {money(o.open_amount)} {o.currency}</option>)}</select>
                </Field>
                <Field label="Cari (faturasızda)"><select name="party_id" defaultValue={sp.cari ?? ''} className="input"><option value="">—</option>{(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
                <Field label="Tür (faturasızda)"><select name="kind" className="input"><option value="on_account">Hesaba (120)</option><option value="advance">Avans (340)</option></select></Field>
                <Field label="Banka / kasa" required><select name="cash_account_id" required defaultValue={(cash ?? []).find((c: any) => c.is_default)?.id} className="input">{(cash ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name} · {c.currency}</option>)}</select></Field>
                <Field label="Tarih" required><DateField name="received_on" defaultValue={todayIso()} required /></Field>
                <Field label="Tutar" required><input name="amount" required inputMode="decimal" defaultValue={pick ? String(pick.open_amount).replace('.', ',') : ''} className="input text-end" /></Field>
                <Field label="Para birimi (faturasızda)"><select name="currency" className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></select></Field>
                <Field label="Not"><input name="note" className="input" placeholder="ör. dekont no" /></Field>
                <div className="sm:col-span-2 lg:col-span-4"><button className="btn-gold">Tahsilatı kaydet</button></div>
              </form>)}
          </Section>)}
        <StatusTabs cur={durum} href={(k) => `/app/accounting/collections?durum=${k}`} tabs={[{ k: 'posted', l: 'Kayıtlı', tone: 'ok' }, { k: 'cancelled', l: 'İptal', tone: 'danger' }]} />
        {error && <p className="text-sm text-danger">Liste okunamadı: {error.message}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>No</th><th>Tarih</th><th>Cari</th><th>Tür</th><th>Fatura</th><th>Hesap</th><th className="text-end">Tutar</th><th>Durum</th><th /></tr></thead>
            <tbody>{(rows ?? []).map((r: any) => (
              <tr key={r.id}>
                <td className="code">{r.number}</td><td>{fmtDate(r.received_on)}</td>
                <td><Link href={`/app/accounting/accounts/${r.party_id}`} className="hover:text-gold">{r.acc_parties?.name}</Link></td>
                <td>{RECEIPT_KIND_TR[r.kind]}</td>
                <td>{r.sales_invoice_id ? <Link href={`/app/accounting/sales/${r.sales_invoice_id}`} className="text-gold">{r.acc_sales_invoices?.number}</Link> : '—'}</td>
                <td>{r.acc_cash_accounts?.name}</td>
                <td className="text-end tabular-nums">{money(r.amount)} {r.currency}</td>
                <td><StatusPill s={r.status === 'posted' ? 'approved' : 'cancelled'} label={r.status === 'posted' ? 'Kayıtlı' : `İptal · ${r.cancel_reason ?? ''}`} /></td>
                <td>{P.receipt && r.status === 'posted' && (
                  <details><summary className="cursor-pointer text-[12px] text-muted hover:text-danger">İptal</summary>
                    <form action={cancelReceipt} className="mt-1 flex gap-1"><input type="hidden" name="id" value={r.id} /><input name="reason" required placeholder="Gerekçe" className="input !w-36 !py-1" /><button className="btn-danger !py-1 text-[12px]">İptal et</button></form>
                  </details>)}</td>
              </tr>))}</tbody>
          </table>
          {!(rows ?? []).length && <Empty compact title="Tahsilat yok" />}
        </div>
      </div>
    </div>
  );
}
