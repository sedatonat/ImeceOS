import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, money } from '@/lib/accounting';
import { AccNav, NoAccess } from '../nav';
import { saveCashAccount } from '../actions';

/** Banka ve kasa hesapları: her biri 100 / 102 altında bir alt hesaptır. Ödeme ve tahsilat buradan seçilir. */
export default async function Banka({ searchParams: sp }: { searchParams: { duzenle?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.setup) return <div><PageHead title="Banka ve kasa" /><NoAccess /></div>;
  const { data: rows, error } = await supabase.from('v_acc_cash_balances').select('*').order('account_code');
  const all = (rows ?? []) as any[];
  const ed = all.find((r) => r.id === sp.duzenle);
  const total = (k: string) => all.filter((r) => r.kind === k && r.is_active).reduce((a, r) => a + Number(r.balance), 0);
  return (
    <div>
      <PageHead title="Banka ve kasa" kicker="Muhasebe · 100 Kasa, 102 Bankalar"
        sub="Yeni hesap açınca hesap planında 102.01, 102.02 … gibi alt hesabı kendiliğinden açılır. Varsayılan hesap, banka seçilmeden girilen ödemelerde kullanılır." />
      <AccNav at="/app/accounting/bank" />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label="Bankalar (102)" value={money(total('bank'))} sub="TRY karşılığı" />
          <Stat label="Kasa (100)" value={money(total('cash'))} sub="TRY karşılığı" />
          <Stat label="Hesap sayısı" value={all.filter((r) => r.is_active).length} />
        </StatGrid>
        {error && <p className="text-sm text-danger">Liste okunamadı: {error.message}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>Hesap</th><th>Ad</th><th>Banka · şube</th><th>IBAN</th><th>Para</th><th className="text-end">Bakiye (TRY)</th><th className="text-end">Döviz bakiye</th><th /></tr></thead>
            <tbody>{all.map((r) => (
              <tr key={r.id} className={r.is_active ? '' : 'text-muted'}>
                <td><Link href={`/app/accounting/ledger?hesap=${encodeURIComponent(r.account_code)}`} className="code text-gold">{r.account_code}</Link></td>
                <td>{r.name}{r.is_default && <span className="ms-1.5 chip">varsayılan</span>}{!r.is_active && <span className="ms-1.5 chip">pasif</span>}</td>
                <td>{[r.bank_name, r.branch].filter(Boolean).join(' · ') || '—'}</td><td className="code">{r.iban ?? '—'}</td><td>{r.currency}</td>
                <td className="text-end tabular-nums">{money(r.balance)}</td>
                <td className="text-end tabular-nums text-muted">{r.currency !== 'TRY' ? money(r.balance_fc) : ''}</td>
                <td>{P.setup && <Link href={`/app/accounting/bank?duzenle=${r.id}`} className="text-[12px] text-muted hover:text-ink">Düzenle</Link>}</td>
              </tr>))}</tbody>
          </table>
          {!all.length && <Empty compact title="Banka / kasa hesabı yok" text="Aşağıdan ilk hesabı açın." />}
        </div>
        {P.setup && (
          <Section title={ed ? `Düzenle · ${ed.name}` : 'Yeni banka / kasa hesabı'}>
            <form action={saveCashAccount} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
              {ed && <input type="hidden" name="id" value={ed.id} />}
              {!ed && <Field label="Tür"><select name="kind" className="input"><option value="bank">Banka (102)</option><option value="cash">Kasa (100)</option></select></Field>}
              <Field label="Ad" required><input name="name" required defaultValue={ed?.name ?? ''} className="input" placeholder="ör. Ana banka TL" /></Field>
              <Field label="Banka"><input name="bank_name" defaultValue={ed?.bank_name ?? ''} className="input" /></Field>
              <Field label="Şube"><input name="branch" defaultValue={ed?.branch ?? ''} className="input" /></Field>
              <Field label="IBAN"><input name="iban" defaultValue={ed?.iban ?? ''} className="input" /></Field>
              {!ed && <Field label="Para birimi"><select name="currency" className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></select></Field>}
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_default" defaultChecked={!!ed?.is_default} /> Varsayılan</label>
              {ed && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_active" defaultChecked={ed.is_active} /> Aktif</label>}
              <div className="flex gap-2"><button className="btn-gold">Kaydet</button>{ed && <Link href="/app/accounting/bank" className="btn-ghost">Vazgeç</Link>}</div>
            </form>
          </Section>)}
      </div>
    </div>
  );
}
