import Link from 'next/link';
import { Search } from 'lucide-react';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, money, SALES_STATUS_TR, todayIso } from '@/lib/accounting';
import { AccNav, NoAccess } from '../nav';
import { saveSalesInvoice } from '../actions';

type SP = { durum?: string; q?: string; yeni?: string };

/** Satış faturaları: işveren hakedişinden ya da elle. Kesilen fatura 120 / 600 / 391 fişini kendiliğinden yazar. */
export default async function Satis({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.sales) return <div><PageHead title="Satış faturaları" /><NoAccess /></div>;
  const durum = sp.durum && SALES_STATUS_TR[sp.durum] ? sp.durum : '';
  let q = supabase.from('acc_sales_invoices').select('*, acc_parties(name), projects(job_no)').order('invoice_date', { ascending: false }).order('number', { ascending: false }).limit(500);
  if (durum) q = q.eq('status', durum);
  if (sp.q) q = q.or(`number.ilike.%${sp.q.replace(/[%,()]/g, '')}%,description.ilike.%${sp.q.replace(/[%,()]/g, '')}%`);
  const [{ data: rows, error }, { data: counts }, { data: parties }, { data: projects }] = await Promise.all([
    q, supabase.from('acc_sales_invoices').select('status'),
    sp.yeni ? supabase.from('acc_parties').select('id, code, name').eq('is_active', true).order('name') : Promise.resolve({ data: [] as any[] }),
    sp.yeni ? supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no') : Promise.resolve({ data: [] as any[] }),
  ]);
  const n = (s: string) => (counts ?? []).filter((c: any) => c.status === s).length;
  const link = (patch: Partial<SP>) => { const u = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]); return `/app/accounting/sales?${u}`; };
  return (
    <div>
      <PageHead title="Satış faturaları" kicker="Muhasebe · 120 / 600 / 391"
        sub="İşveren hakedişinden kesmek için hakediş ekranında (işveren onayından sonra) 'Satış faturası kes' düğmesini kullanın; teminat, stopaj, KDV tevkifatı ve avans mahsubu oradan gelir.">
        <Link href="/app/cost/client-payments" className="btn-ghost">İşveren hakedişleri</Link>
        {P.sales && <Link href={link({ yeni: '1' })} className="btn-gold">Yeni satış faturası</Link>}
      </PageHead>
      <AccNav at="/app/accounting/sales" />
      <div className="space-y-3 p-4 sm:p-6">
        {sp.yeni && P.sales && (
          <Section title="Yeni satış faturası (elle)" action={<Link href={link({ yeni: undefined })} className="text-[12px] text-muted hover:text-ink">Kapat</Link>}>
            <form action={saveSalesInvoice} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
              <Field label="Cari" required><select name="party_id" required className="input"><option value="">—</option>{(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
              <Field label="Proje"><select name="project_id" className="input"><option value="">—</option>{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
              <Field label="Fatura tarihi" required><DateField name="invoice_date" defaultValue={todayIso()} required /></Field>
              <Field label="Vade"><DateField name="due_date" /></Field>
              <Field label="Açıklama" required wide><input name="description" required className="input" placeholder="ör. Ek iş bedeli" /></Field>
              <Field label="Tutar (KDV hariç)" required><input name="net_amount" required inputMode="decimal" className="input text-end" /></Field>
              <Field label="KDV %"><input name="vat_pct" defaultValue="20" inputMode="decimal" className="input text-end" /></Field>
              <Field label="KDV tevkifatı"><select name="vat_wh_ratio" className="input"><option value="0">Yok</option><option value="0.4">4/10 (yapım işi)</option><option value="0.5">5/10</option><option value="0.7">7/10</option><option value="0.9">9/10</option></select></Field>
              <Field label="Para birimi"><select name="currency" className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></select></Field>
              <Field label="Teminat kesintisi"><input name="retention" inputMode="decimal" className="input text-end" /></Field>
              <Field label="Stopaj"><input name="withholding" inputMode="decimal" className="input text-end" /></Field>
              <Field label="Avans mahsubu"><input name="advance_recovery" inputMode="decimal" className="input text-end" /></Field>
              <Field label="Diğer kesinti"><input name="other_deductions" inputMode="decimal" className="input text-end" /></Field>
              <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><button className="btn-ghost">Taslak kaydet</button><button name="issue" value="1" className="btn-gold">Kes ve fişle</button></div>
            </form>
          </Section>)}
        <StatusTabs cur={durum} href={(k) => link({ durum: k || undefined })} tabs={[{ k: '', l: 'Tümü' }, ...Object.entries(SALES_STATUS_TR).map(([k, l]) => ({ k, l, n: n(k), tone: k === 'issued' ? 'warn' as const : k === 'paid' ? 'ok' as const : undefined }))]} />
        <form className="flex max-w-sm items-center gap-2 rounded-lg border border-border bg-canvas px-2.5">
          {durum && <input type="hidden" name="durum" value={durum} />}
          <Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q ?? ''} placeholder="Fatura no ya da açıklama…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </form>
        <FilterChips chips={sp.q ? [{ label: <>Arama: <b>{sp.q}</b></>, href: link({ q: undefined }) }] : []} clear="/app/accounting/sales" />
        {error && <p className="text-sm text-danger">Liste okunamadı: {error.message}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>No</th><th>Tarih</th><th>Vade</th><th>Cari</th><th>Proje</th><th>Açıklama</th><th className="text-end">KDV hariç</th><th className="text-end">Tahsil edilecek</th><th>Durum</th></tr></thead>
            <tbody>{(rows ?? []).map((r: any) => (
              <tr key={r.id}>
                <td><Link href={`/app/accounting/sales/${r.id}`} className="code text-gold">{r.number}</Link></td>
                <td className="whitespace-nowrap">{fmtDate(r.invoice_date)}</td><td className="whitespace-nowrap">{fmtDate(r.due_date)}</td>
                <td>{r.acc_parties?.name}</td><td className="text-muted">{r.projects?.job_no ?? '—'}</td>
                <td className="max-w-[320px] truncate">{r.description}</td>
                <td className="text-end tabular-nums">{money(r.net_amount)} {r.currency}</td>
                <td className="text-end tabular-nums font-medium">{money(r.receivable)}</td>
                <td><StatusPill s={r.status === 'issued' ? 'pending' : r.status} label={SALES_STATUS_TR[r.status]} /></td>
              </tr>))}</tbody>
          </table>
          {!(rows ?? []).length && <Empty compact title="Satış faturası yok" />}
        </div>
      </div>
    </div>
  );
}
