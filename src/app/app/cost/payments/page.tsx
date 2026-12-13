import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { CostNav } from '../nav';
import { addPayment } from '../actions';

export default async function Odemeler() {
  const { supabase } = await requireActive();
  const [{ data: rows, error }, { data: vendors }, { data: cash }] = await Promise.all([
    supabase.from('v_payables').select('*').gt('open_amount', 0).order('due_date', { nullsFirst: false }).limit(500),
    supabase.from('vendors').select('id, name').neq('status', 'candidate'),
    supabase.from('acc_cash_accounts').select('id, name, kind, currency, is_default').eq('is_active', true).order('is_default', { ascending: false }).order('name'),
  ]);
  const name = new Map((vendors ?? []).map((v) => [v.id, v.name]));
  const today = new Date().toISOString().slice(0, 10);
  // Tedarikçi bakiyesi: para birimleri karıştırılmaz.
  const balance = new Map<string, number>();
  for (const r of rows ?? []) { const k = `${name.get(r.vendor_id) ?? '—'} · ${r.currency}`; balance.set(k, (balance.get(k) ?? 0) + Number(r.open_amount)); }
  return (
    <div>
      <PageHead title="Ödeme listesi" kicker="Onaylı fatura ve taşeron hakedişinin açık tutarı, vade sırasıyla" />
      <CostNav at="/app/cost/payments" />
      <div className="space-y-4 p-4 sm:p-6">
        {error && <p className="text-sm text-danger">Liste okunamadı: {error.message}</p>}
        {!!balance.size && <div className="flex flex-wrap gap-2">{Array.from(balance).map(([k, v]) => <span key={k} className="card px-3 py-1.5 text-[13px]">{k}: <b className="num">{fmtNum(v)}</b></span>)}</div>}
        {!rows?.length && !error && <p className="text-sm text-muted">Ödenecek onaylı kayıt yok.</p>}
        {(rows ?? []).map((r) => (
          <section key={r.id} className="card flex flex-wrap items-end gap-3 p-3 text-sm">
            <div className="min-w-[220px] flex-1">
              <Link href={`/app/cost/${r.kind === 'invoice' ? 'invoices' : 'progress-payments'}/${r.id}`} className="font-semibold text-gold">{r.kind === 'invoice' ? 'Fatura' : 'Hakediş'} {r.ref}</Link>
              <p className="text-muted">{name.get(r.vendor_id) ?? '—'}</p>
              <p className={r.due_date && r.due_date < today ? 'text-danger' : 'text-muted'}>Vade {fmtDate(r.due_date)}</p>
            </div>
            <p className="num">toplam {fmtNum(r.total)} · ödenen {fmtNum(r.paid)} · <b>açık {fmtNum(r.open_amount)} {r.currency}</b></p>
            <form action={addPayment} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name={r.kind === 'invoice' ? 'invoice_id' : 'hakedis_id'} value={r.id} />
              <label className="text-[11px] text-muted">Tarih<DateField name="paid_on" defaultValue={today} className="input !w-36" /></label>
              <label className="text-[11px] text-muted">Tutar<input name="amount" required inputMode="decimal" defaultValue={numberInput(r.open_amount)} className="input !w-32 text-end" /></label>
              {!!cash?.length && <label className="text-[11px] text-muted">Hangi hesaptan<select name="cash_account_id" className="input !w-48" defaultValue={(cash.find((c: any) => c.currency === r.currency && c.is_default) ?? cash.find((c: any) => c.currency === r.currency) ?? cash[0]).id}>{cash.map((c: any) => <option key={c.id} value={c.id}>{c.kind === 'cash' ? 'Kasa' : 'Banka'} · {c.name} · {c.currency}</option>)}</select></label>}
              <button className="btn-ghost">Ödemeyi kaydet</button>
            </form>
          </section>
        ))}
      </div>
    </div>
  );
}
