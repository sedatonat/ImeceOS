import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, Section, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, balanceText, BUCKETS, money, PARTY_KIND_TR } from '@/lib/accounting';
import { AccNav, NoAccess } from '../nav';
import { saveParty } from '../actions';

type SP = { tur?: string; q?: string; bakiye?: string; yeni?: string };

/** Cari kartlar: müşteri, tedarikçi, taşeron, personel. Bakiye ve yaşlandırma (0-30 / 31-60 / 61-90 / 90+). */
export default async function Cariler({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.party) return <div><PageHead title="Cariler" /><NoAccess /></div>;
  let q = supabase.from('v_acc_party_balances').select('*').order('name').limit(1000);
  if (sp.tur && PARTY_KIND_TR[sp.tur]) q = q.eq('kind', sp.tur);
  if (sp.q) q = q.or(`name.ilike.%${sp.q.replace(/[%,()]/g, '')}%,code.ilike.%${sp.q.replace(/[%,()]/g, '')}%,tax_no.ilike.%${sp.q.replace(/[%,()]/g, '')}%`);
  const [{ data: rows, error }, { data: aging }, { data: vendors }] = await Promise.all([
    q, supabase.from('v_acc_aging').select('party_id, side, bucket, open_amount, currency'),
    sp.yeni ? supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name') : Promise.resolve({ data: [] as any[] }),
  ]);
  const shown = ((rows ?? []) as any[]).filter((r) => sp.bakiye !== '1' || Math.abs(Number(r.balance)) > 0.005);
  const age = new Map<string, Record<string, number>>();
  for (const a of (aging ?? []) as any[]) {
    if (!a.party_id || a.currency !== 'TRY') continue;
    const m = age.get(a.party_id) ?? {}; m[a.bucket] = (m[a.bucket] ?? 0) + Number(a.open_amount) * (a.side === 'payable' ? -1 : 1); age.set(a.party_id, m);
  }
  const link = (patch: Partial<SP>) => { const u = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]); return `/app/accounting/accounts?${u}`; };
  const cur = sp.tur && PARTY_KIND_TR[sp.tur] ? sp.tur : '';
  return (
    <div>
      <PageHead title="Cariler" kicker="Muhasebe · cari kart, bakiye, yaşlandırma"
        sub="Tedarikçi ve taşeron carisi ilk faturasında kendiliğinden açılır. İşveren carisi sözleşmeye bağlanır ya da ilk satış faturasında işveren adından açılır.">
        {P.party && <Link href={link({ yeni: '1' })} className="btn-gold">Yeni cari</Link>}
      </PageHead>
      <AccNav at="/app/accounting/accounts" />
      <div className="space-y-3 p-4 sm:p-6">
        {sp.yeni && P.party && (
          <Section title="Yeni cari kart" action={<Link href={link({ yeni: undefined })} className="text-[12px] text-muted hover:text-ink">Kapat</Link>}>
            <form action={saveParty} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Ad / unvan" required><input name="name" required className="input" /></Field>
              <Field label="Tür"><select name="kind" className="input">{Object.entries(PARTY_KIND_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label="Kod" hint="Boşsa CR-00001 gibi verilir"><input name="code" className="input" /></Field>
              <Field label="Tedarikçi kaydı"><select name="vendor_id" className="input"><option value="">—</option>{(vendors ?? []).map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
              <Field label="Vergi no / TCKN"><input name="tax_no" className="input" /></Field>
              <Field label="Vergi dairesi"><input name="tax_office" className="input" /></Field>
              <Field label="Vade (gün)"><input name="payment_days" inputMode="numeric" className="input" /></Field>
              <Field label="IBAN"><input name="iban" className="input" /></Field>
              <Field label="E-posta"><input name="email" type="email" className="input" /></Field>
              <Field label="Telefon"><input name="phone" className="input" /></Field>
              <Field label="Adres" wide><input name="address" className="input" /></Field>
              <div className="sm:col-span-2 lg:col-span-4"><button className="btn-gold">Kaydet</button></div>
            </form>
          </Section>)}
        <StatusTabs cur={cur} href={(k) => link({ tur: k || undefined })} tabs={[{ k: '', l: 'Tümü' }, ...Object.entries(PARTY_KIND_TR).map(([k, l]) => ({ k, l }))]} />
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm">
            {Object.entries(sp).filter(([k, v]) => v && k !== 'q').map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q ?? ''} placeholder="Ad, kod ya da vergi no…" className="w-full bg-transparent py-2 text-sm outline-none" />
          </form>
          <Link href={link({ bakiye: sp.bakiye === '1' ? undefined : '1' })} className={`btn-ghost !py-2 ${sp.bakiye === '1' ? 'border-gold/60 text-gold' : ''}`}>Yalnız bakiyesi olanlar</Link>
        </div>
        <FilterChips chips={sp.q ? [{ label: <>Arama: <b>{sp.q}</b></>, href: link({ q: undefined }) }] : []} clear="/app/accounting/accounts" />
        {error && <p className="text-sm text-danger">Liste okunamadı: {error.message}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>Kod</th><th>Ad</th><th>Tür</th><th className="text-end">Borç</th><th className="text-end">Alacak</th><th className="text-end">Bakiye</th>{BUCKETS.map(([k, l]) => <th key={k} className="text-end whitespace-nowrap">{l}</th>)}</tr></thead>
            <tbody>{shown.map((r) => { const a = age.get(r.id) ?? {}; return (
              <tr key={r.id} className={r.is_active ? '' : 'text-muted'}>
                <td className="code">{r.code}</td>
                <td><Link href={`/app/accounting/accounts/${r.id}`} className="hover:text-gold">{r.name}</Link></td>
                <td>{PARTY_KIND_TR[r.kind]}</td>
                <td className="text-end tabular-nums">{money(r.debit, true)}</td><td className="text-end tabular-nums">{money(r.credit, true)}</td>
                <td className="text-end tabular-nums font-medium">{balanceText(Number(r.balance))}</td>
                {BUCKETS.map(([k]) => <td key={k} className={`text-end tabular-nums ${k === '90+' && a[k] ? 'text-danger' : ''}`}>{a[k] ? money(a[k]) : ''}</td>)}
              </tr>); })}</tbody>
          </table>
          {!shown.length && <Empty compact title="Cari yok" text="Onaylanan ilk faturayla tedarikçi carisi açılır; müşteri carisini buradan ekleyin." />}
        </div>
        <p className="text-[12px] text-muted">Yaşlandırma vadeye göre, yalnız TL açık kalemler. Artı: alacağımız (satış faturası) · eksi: borcumuz (onaylı fatura ve hakediş).</p>
      </div>
    </div>
  );
}
