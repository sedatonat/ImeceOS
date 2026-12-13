import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, balanceText, BUCKETS, money, PARTY_KIND_TR, range } from '@/lib/accounting';
import { AccNav, NoAccess, RangeBar } from '../../nav';
import { saveParty } from '../../actions';

/** Cari kart ve ekstre: devir, hareketler, yürüyen bakiye; açık kalemler yaşlarıyla. */
export default async function Cari({ params, searchParams: sp }: { params: { id: string }; searchParams: { bas?: string; bit?: string; duzenle?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.party) return <div><PageHead title="Cari" /><NoAccess /></div>;
  const { data: p } = await supabase.from('acc_parties').select('*').eq('id', params.id).maybeSingle();
  if (!p) notFound();
  const { from, to } = range(sp);
  const [{ data: st }, { data: open }, { data: vendor }] = await Promise.all([
    P.view ? supabase.rpc('acc_ledger', { p_account: null, p_party: p.id, p_from: from, p_to: to }) : Promise.resolve({ data: [] as any[] }),
    supabase.from('v_acc_aging').select('*').eq('party_id', p.id).order('due_date'),
    p.vendor_id ? supabase.from('vendors').select('id, name').eq('id', p.vendor_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const list = (st ?? []) as any[];
  const edit = sp.duzenle === '1' && P.party;
  return (
    <div>
      <PageHead title={p.name} back={{ href: '/app/accounting/accounts', label: 'Cariler' }}
        meta={<><span className="code">{p.code}</span><span>{PARTY_KIND_TR[p.kind]}</span>{p.tax_no && <span>VKN {p.tax_no}</span>}{vendor && <Link href={`/app/vendors/${vendor.id}`} className="text-gold">Tedarikçi kaydı →</Link>}{!p.is_active && <span className="text-danger">Pasif</span>}</>}>
        {P.party && !edit && <Link href={`/app/accounting/accounts/${p.id}?duzenle=1`} className="btn-ghost">Kartı düzenle</Link>}
        {P.receipt && <Link href={`/app/accounting/collections?cari=${p.id}`} className="btn-ghost">Tahsilat gir</Link>}
      </PageHead>
      <AccNav at="/app/accounting/accounts" />
      <div className="space-y-4 p-4 sm:p-6">
        {edit && (
          <Section title="Cari kart">
            <form action={saveParty} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <input type="hidden" name="id" value={p.id} />
              {p.vendor_id && <input type="hidden" name="vendor_id" value={p.vendor_id} />}
              <Field label="Ad / unvan" required><input name="name" required defaultValue={p.name} className="input" /></Field>
              <Field label="Tür"><select name="kind" defaultValue={p.kind} className="input">{Object.entries(PARTY_KIND_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label="Vergi no / TCKN"><input name="tax_no" defaultValue={p.tax_no ?? ''} className="input" /></Field>
              <Field label="Vergi dairesi"><input name="tax_office" defaultValue={p.tax_office ?? ''} className="input" /></Field>
              <Field label="Vade (gün)"><input name="payment_days" defaultValue={p.payment_days ?? ''} className="input" /></Field>
              <Field label="IBAN"><input name="iban" defaultValue={p.iban ?? ''} className="input" /></Field>
              <Field label="E-posta"><input name="email" defaultValue={p.email ?? ''} className="input" /></Field>
              <Field label="Telefon"><input name="phone" defaultValue={p.phone ?? ''} className="input" /></Field>
              <Field label="Adres" wide><input name="address" defaultValue={p.address ?? ''} className="input" /></Field>
              <Field label="Not" wide><input name="note" defaultValue={p.note ?? ''} className="input" /></Field>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_active" defaultChecked={p.is_active} /> Aktif</label>
              <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><button className="btn-gold">Kaydet</button><Link href={`/app/accounting/accounts/${p.id}`} className="btn-ghost">Vazgeç</Link></div>
            </form>
          </Section>)}

        <Section title="Açık kalemler" sub="Vadeye göre yaş" pad={false}>
          {(open ?? []).length ? (
            <table className="tbl min-w-full"><thead><tr><th>Belge</th><th>Tarih</th><th>Vade</th><th>Yaş</th><th className="text-end">Açık tutar</th></tr></thead>
              <tbody>{(open ?? []).map((o: any) => <tr key={o.doc_id}>
                <td>{o.doc_type === 'sales_invoice' ? <Link href={`/app/accounting/sales/${o.doc_id}`} className="text-gold">{o.ref}</Link> : <Link href={`/app/cost/${o.doc_type === 'invoice' ? 'invoices' : 'progress-payments'}/${o.doc_id}`} className="text-gold">{o.ref}</Link>} <span className="text-muted">{o.side === 'receivable' ? 'alacak' : 'borç'}</span></td>
                <td>{fmtDate(o.doc_date)}</td><td>{fmtDate(o.due_date)}</td>
                <td className={o.bucket === '90+' ? 'text-danger' : o.bucket === 'not_due' ? 'text-muted' : ''}>{BUCKETS.find(([k]) => k === o.bucket)?.[1]}</td>
                <td className="text-end tabular-nums">{money(o.open_amount)} {o.currency}</td></tr>)}</tbody></table>
          ) : <Empty compact title="Açık kalem yok" />}
        </Section>

        {P.view && <Section title="Cari ekstre" action={<RangeBar from={from} to={to} />} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-full">
            <thead><tr><th>Tarih</th><th>Fiş</th><th>Hesap</th><th>Açıklama</th><th className="text-end">Borç</th><th className="text-end">Alacak</th><th className="text-end">Bakiye</th></tr></thead>
            <tbody>{list.map((r, i) => <tr key={i} className={i === 0 ? 'bg-surface-2/40 font-medium' : ''}>
              <td className="whitespace-nowrap">{fmtDate(r.entry_date)}</td>
              <td>{r.journal_id ? <Link href={`/app/accounting/entries/${r.journal_id}`} className="code text-gold">{r.number}</Link> : ''}</td>
              <td className="code">{r.account_code ?? ''}</td><td className="max-w-[360px] truncate">{r.description}</td>
              <td className="text-end tabular-nums">{money(r.debit, true)}</td><td className="text-end tabular-nums">{money(r.credit, true)}</td>
              <td className="text-end tabular-nums">{balanceText(Number(r.balance))}</td></tr>)}</tbody>
          </table></div>
        </Section>}
      </div>
    </div>
  );
}
