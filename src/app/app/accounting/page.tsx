import Link from 'next/link';
import { Banknote, HandCoins, Landmark, TrendingDown, TrendingUp } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, More, Section, Stat, StatGrid, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, BUCKETS, JOURNAL_KIND_TR, JOURNAL_STATUS_TR, money, monthStart, todayIso } from '@/lib/accounting';
import { AccNav, NoAccess } from './nav';

/** Muhasebe özeti: banka / kasa bakiyeleri, alacak, borç, bu ay gelir ve gider. */
export default async function Muhasebe() {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageHead title="Muhasebe" /><NoAccess /></div>;
  const today = todayIso(), m0 = monthStart();
  const [{ data: cash }, { data: tb }, { data: month }, { data: aging }, { data: last }] = await Promise.all([
    supabase.from('v_acc_cash_balances').select('*').eq('is_active', true).order('account_code'),
    supabase.rpc('acc_trial_balance', { p_from: '1990-01-01', p_to: today, p_level: 1 }),
    supabase.rpc('acc_income_statement', { p_from: m0, p_to: today }),
    supabase.from('v_acc_aging').select('side, bucket, open_amount, currency'),
    supabase.from('acc_journals').select('id, number, entry_date, description, kind, status').order('created_at', { ascending: false }).limit(8),
  ]);
  const bal = (codes: string[]) => ((tb ?? []) as any[]).filter((r) => codes.includes(r.code)).reduce((a, r) => a + Number(r.close_debit) - Number(r.close_credit), 0);
  const cashTotal = (cash ?? []).reduce((a, c: any) => a + Number(c.balance), 0);
  const recv = bal(['120', '121']), pay = -bal(['320', '321']);
  const inc = ((month ?? []) as any[]).filter((r) => Number(r.amount) > 0).reduce((a, r) => a + Number(r.amount), 0);
  const exp = -((month ?? []) as any[]).filter((r) => Number(r.amount) < 0).reduce((a, r) => a + Number(r.amount), 0);
  const age = (side: string, b: string) => ((aging ?? []) as any[]).filter((x) => x.side === side && x.bucket === b && x.currency === 'TRY').reduce((a, x) => a + Number(x.open_amount), 0);
  const fx = ((aging ?? []) as any[]).some((x) => x.currency !== 'TRY');

  return (
    <div>
      <PageHead title="Muhasebe" kicker="Tekdüzen hesap planı · yevmiye · cari · banka" sub="Fatura, hakediş, ödeme, satış faturası ve tahsilat onaylandığında fişi kendiliğinden düşer. Elle fiş yalnız düzeltme ve açılış içindir.">
        <Link href="/app/accounting/trial-balance" className="btn-ghost">Mizan</Link>
        <a href={`/app/accounting/entries/csv?bas=${m0}&bit=${today}`} className="btn-ghost">Yevmiye CSV</a>
        {P.post && <Link href="/app/accounting/entries/new" className="btn-gold">Yeni fiş</Link>}
      </PageHead>
      <AccNav at="/app/accounting" />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={5}>
          <Stat label="Banka ve kasa" value={money(cashTotal)} icon={Landmark} href="/app/accounting/bank" sub={`${(cash ?? []).length} hesap · TRY`} />
          <Stat label="Alacak (120–121)" value={money(recv)} icon={HandCoins} href="/app/accounting/accounts?tur=customer" tone="info" />
          <Stat label="Borç (320–321)" value={money(pay)} icon={Banknote} href="/app/accounting/accounts?tur=supplier" tone="warn" />
          <Stat label="Bu ay gelir" value={money(inc)} icon={TrendingUp} tone="ok" sub="6. sınıf alacak bakiyeleri" href="/app/accounting/reports" />
          <Stat label="Bu ay gider ve maliyet" value={money(exp)} icon={TrendingDown} tone="danger" sub="6 ve 7. sınıf borç bakiyeleri" href="/app/accounting/reports" />
        </StatGrid>

        <div className="grid gap-4 xl:grid-cols-2">
          <Section title="Banka ve kasa bakiyeleri" action={<More href="/app/accounting/bank" />} pad={false}>
            {(cash ?? []).length ? (
              <table className="tbl min-w-full"><thead><tr><th>Hesap</th><th>Ad</th><th className="text-end">Bakiye (TRY)</th><th className="text-end">Döviz</th></tr></thead>
                <tbody>{(cash ?? []).map((c: any) => <tr key={c.id}><td className="code">{c.account_code}</td><td>{c.name}{c.is_default && <span className="ms-1.5 chip">varsayılan</span>}</td><td className="text-end tabular-nums">{money(c.balance)}</td><td className="text-end tabular-nums text-muted">{c.currency !== 'TRY' ? `${money(c.balance_fc)} ${c.currency}` : ''}</td></tr>)}</tbody></table>
            ) : <Empty compact title="Banka / kasa hesabı yok" text="Ödeme ve tahsilat için en az bir hesap açın." action={<Link href="/app/accounting/bank" className="btn-ghost">Hesap aç</Link>} />}
          </Section>
          <Section title="Yaşlandırma" sub={`Açık kalemler · TRY${fx ? ' (dövizliler Cariler ekranında)' : ''}`} action={<More href="/app/accounting/accounts" />} pad={false}>
            <table className="tbl min-w-full"><thead><tr><th /> {BUCKETS.map(([k, l]) => <th key={k} className="text-end">{l}</th>)}</tr></thead>
              <tbody>{[['receivable', 'Alacak'], ['payable', 'Borç']].map(([s, l]) => <tr key={s}><td className="font-medium">{l}</td>{BUCKETS.map(([k]) => <td key={k} className={`text-end tabular-nums ${k === '90+' && age(s, k) > 0 ? 'text-danger' : ''}`}>{money(age(s, k), true)}</td>)}</tr>)}</tbody></table>
          </Section>
        </div>

        <Section title="Son fişler" action={<More href="/app/accounting/entries" />} pad={false}>
          {(last ?? []).length ? (
            <table className="tbl min-w-full"><thead><tr><th>No</th><th>Tarih</th><th>Açıklama</th><th>Tür</th><th>Durum</th></tr></thead>
              <tbody>{(last ?? []).map((j: any) => <tr key={j.id}><td><Link href={`/app/accounting/entries/${j.id}`} className="code text-gold">{j.number}</Link></td><td>{fmtDate(j.entry_date)}</td><td className="max-w-[420px] truncate">{j.description}</td><td>{JOURNAL_KIND_TR[j.kind]}</td><td><StatusPill s={j.status === 'posted' ? 'approved' : 'draft'} label={JOURNAL_STATUS_TR[j.status]} /></td></tr>)}</tbody></table>
          ) : <Empty compact title="Henüz fiş yok" text="Onaylanan ilk fatura ya da hakedişle fişler düşmeye başlar." />}
        </Section>
      </div>
    </div>
  );
}
