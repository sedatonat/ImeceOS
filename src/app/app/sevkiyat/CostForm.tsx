import DateField from '@/components/DateField';
export default function CostForm({ level, hidden, action }: { level: string; hidden: Record<string, string>; action: (f: FormData) => Promise<void> }) {
  return (
    <form action={action} className="mt-3 grid gap-2">
      <input type="hidden" name="level" value={level} />
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="grid grid-cols-2 gap-1"><input name="invoice_no" required placeholder="Fatura no" className="input" /><DateField name="invoice_date" required className="input" /></div>
      <input name="company" required placeholder="Kesen firma" className="input" />
      <input name="issued_to" required placeholder="Kesilen firma" className="input" />
      <input name="description" placeholder="Açıklama (navlun, gümrük, liman…)" className="input" />
      <div className="grid grid-cols-2 gap-1"><input name="amount" required placeholder="Tutar" className="input" /><select name="currency" className="input"><option>USD</option><option>EUR</option><option>TRY</option></select></div>
      <input name="cost_code" placeholder="Maliyet kodu" className="input" />
      <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="is_backcharge" /> Ters fatura (backcharge)</label>
      <button className="btn-gold">Ekle</button>
    </form>
  );
}
