import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Empty, Props, Section, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { accPerms, money, SALES_STATUS_TR } from '@/lib/accounting';
import { AccNav, NoAccess } from '../../nav';
import { deleteSalesDraft, setSalesStatus } from '../../actions';
import { draftFromSales } from '../../../edoc/actions';

/** Satış faturası: tutar dökümü, fişi, tahsilatları; taslakta kes, kesilmişte iptal. */
export default async function SalesInvoice({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.sales) return <div><PageHead title="Satış faturası" /><NoAccess /></div>;
  const { data: s } = await supabase.from('acc_sales_invoices').select('*, acc_parties(id, name, code), projects(job_no, name)').eq('id', params.id).maybeSingle();
  if (!s) notFound();
  const [{ data: rec }, { data: js }, { data: bill }, { data: ed }] = await Promise.all([
    supabase.from('acc_receipts').select('id, number, received_on, amount, status, cancel_reason').eq('sales_invoice_id', s.id).order('received_on'),
    supabase.from('acc_journals').select('id, number, kind').eq('source_table', 'acc_sales_invoices').eq('source_id', s.id).order('created_at'),
    s.billing_id ? supabase.from('fin_client_billings').select('id, period_no').eq('id', s.billing_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('edoc_documents').select('id, number, status').eq('source_type', 'sales_invoice').eq('source_id', s.id).not('status', 'in', '(rejected,cancelled)').maybeSingle(),
  ]);
  const paid = (rec ?? []).filter((r: any) => r.status === 'posted').reduce((a: number, r: any) => a + Number(r.amount), 0);
  const open = Number(s.receivable) - paid;
  const row = (l: string, v: number, sign = '') => (v ? <><dt>{l}</dt><dd className="text-end tabular-nums">{sign}{money(v)}</dd></> : null);
  return (
    <div>
      <PageHead title={`${s.number} · ${s.acc_parties?.name ?? ''}`} back={{ href: '/app/accounting/sales', label: 'Satış faturaları' }}
        status={<StatusMark s={s.status === 'issued' ? 'pending' : s.status} label={SALES_STATUS_TR[s.status]} />}
        meta={<><span>{fmtDate(s.invoice_date)}</span><span>Vade {fmtDate(s.due_date)}</span><span>{s.currency}</span>{bill && <Link href={`/app/cost/client-payments/${bill.id}`} className="text-gold">IPA-{String(bill.period_no).padStart(2, '0')} →</Link>}</>}>
        {P.sales && s.status === 'draft' && <form action={deleteSalesDraft}><input type="hidden" name="id" value={s.id} /><button className="btn-ghost">Taslağı sil</button></form>}
        {ed ? <Link href={`/app/edoc?id=${ed.id}`} className="btn-ghost">E-belge {ed.number ?? 'taslağı'} →</Link>
          : P.sales && ['issued', 'paid'].includes(s.status) && <form action={draftFromSales}><input type="hidden" name="sales_invoice_id" value={s.id} /><button className="btn-ghost">E-fatura taslağı</button></form>}
        {P.receipt && s.status === 'issued' && <Link href={`/app/accounting/collections?cari=${s.party_id}&fatura=${s.id}`} className="btn-ghost">Tahsilat gir</Link>}
        {P.sales && s.status === 'draft' && <form action={setSalesStatus}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="to" value="issued" /><button className="btn-gold">Kes ve fişle</button></form>}
      </PageHead>
      <AccNav at="/app/accounting/sales" />
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Section title="Tutar dökümü">
            <p className="mb-3 text-[13px]">{s.description}</p>
            <dl className="grid max-w-md grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
              <dt>Tutar (KDV hariç)</dt><dd className="text-end tabular-nums">{money(s.net_amount)}</dd>
              <dt>KDV %{Number(s.vat_pct)}</dt><dd className="text-end tabular-nums">+ {money(s.vat_amount)}</dd>
              {row('KDV tevkifatı (işverence ödenir)', Number(s.vat_withheld), '− ')}
              {row('Stopaj', Number(s.withholding), '− ')}
              {row('Teminat kesintisi', Number(s.retention), '− ')}
              {row('Avans mahsubu', Number(s.advance_recovery), '− ')}
              {row('Diğer kesinti', Number(s.other_deductions), '− ')}
              <dt className="border-t border-border pt-1.5 font-semibold">Tahsil edilecek</dt><dd className="border-t border-border pt-1.5 text-end text-[16px] font-semibold tabular-nums text-gold">{money(s.receivable)} {s.currency}</dd>
              {s.status !== 'draft' && <><dt className="text-muted">Tahsil edilen</dt><dd className="text-end tabular-nums text-muted">{money(paid)}</dd><dt className="font-medium">Açık</dt><dd className="text-end font-medium tabular-nums">{money(open)}</dd></>}
            </dl>
          </Section>
          <Section title="Tahsilatlar" pad={false}>
            {(rec ?? []).length ? (
              <table className="tbl min-w-full"><thead><tr><th>No</th><th>Tarih</th><th className="text-end">Tutar</th><th>Durum</th></tr></thead>
                <tbody>{(rec ?? []).map((r: any) => <tr key={r.id} className={r.status === 'posted' ? '' : 'text-muted line-through'}><td className="code">{r.number}</td><td>{fmtDate(r.received_on)}</td><td className="text-end tabular-nums">{money(r.amount)}</td><td>{r.status === 'posted' ? 'Kayıtlı' : `İptal · ${r.cancel_reason ?? ''}`}</td></tr>)}</tbody></table>
            ) : <Empty compact title="Tahsilat yok" />}
          </Section>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Props title="Fatura" rows={[
            ['Cari', <Link key="c" href={`/app/accounting/accounts/${s.party_id}`} className="text-gold">{s.acc_parties?.code} · {s.acc_parties?.name}</Link>],
            ['Proje', s.projects ? `${s.projects.job_no} · ${s.projects.name}` : '—'],
            ['Kesildi', s.issued_at ? fmtDateTime(s.issued_at) : '—'],
            ['Fiş', (js ?? []).length ? <span key="j" className="flex flex-wrap gap-2">{(js ?? []).map((j: any) => <Link key={j.id} href={`/app/accounting/entries/${j.id}`} className="code text-gold">{j.number}{j.kind === 'reversal' ? ' (ters)' : ''}</Link>)}</span> : '—'],
            ...(s.status === 'cancelled' ? [['İptal', `${fmtDateTime(s.cancelled_at)} · ${s.cancel_reason ?? ''}`] as [string, string]] : []),
          ]} />
          {P.sales && s.status === 'issued' && paid === 0 && (
            <form action={setSalesStatus} className="card grid gap-2 p-4">
              <p className="text-[13px] font-semibold">Faturayı iptal et</p>
              <p className="text-[12px] text-muted">Fişi bugünün tarihiyle ters kayıtla kapatılır. Tahsilatı olan fatura iptal edilmez.</p>
              <input type="hidden" name="id" value={s.id} /><input type="hidden" name="to" value="cancelled" />
              <input name="reason" required className="input" placeholder="Gerekçe" />
              <button className="btn-danger">İptal et</button>
            </form>)}
        </aside>
      </div>
    </div>
  );
}
