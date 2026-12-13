import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { Columns, Donut, Empty, Section } from '@/components/ui';
import { money } from '@/lib/portfolio';
import { tx, L, uiLocale } from '@/lib/tx';

export const SHORTCUTS: [string, string][] = L([['/app/requisitions/new', 'New purchase requisition'], ['/app/warehouse/new', 'Open a warehouse document'], ['/app/site/daily', 'Daily site report'], ['/app/cost/payments', 'Payment list']]);

/** Lobby strip: monthly invoice amount, requisition breakdown, frequent actions. Data is limited by RLS to what the user sees. */
export default async function Lobby({ shortcuts = SHORTCUTS }: { shortcuts?: [string, string][] }) {
  const { supabase } = await requireActive();
  const now = new Date();
  const keys = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)).toISOString().slice(0, 7));
  const count = (s: string) => supabase.from('mr').select('id', { count: 'exact', head: true }).eq('status', s);
  const [{ data: inv }, draft, waiting, approved] = await Promise.all([
    supabase.from('invoices').select('invoice_date, net_amount, currency, status').gte('invoice_date', `${keys[0]}-01`),
    count('draft'), count('waiting'), count('approved'),
  ]);
  const good = (inv ?? []).filter((i: any) => !['rejected', 'void'].includes(i.status));
  // Mixed currencies are not summed: the most used currency is shown.
  const n = new Map<string, number>();
  for (const i of good) n.set(i.currency, (n.get(i.currency) ?? 0) + 1);
  const cur = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const months = keys.map((k) => {
    const v = good.filter((i: any) => i.currency === cur && String(i.invoice_date).startsWith(k)).reduce((a: number, i: any) => a + Number(i.net_amount), 0);
    return { label: new Date(`${k}-01T00:00:00Z`).toLocaleDateString(uiLocale(), { month: 'short', timeZone: 'UTC' }), v, text: money(v, null) };
  });
  const parts = [
    { label: tx('Approved requisitions'), v: approved.count ?? 0, tone: 'ok' as const },
    { label: tx('In approval'), v: waiting.count ?? 0, tone: 'warn' as const },
    { label: tx('Draft'), v: draft.count ?? 0, tone: 'muted' as const },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Section title={tx('Monthly invoice amount')} sub={cur ? tx('Last 6 months · {cur}, excl. VAT', { cur }) : tx('Last 6 months')} className="lg:col-span-5" action={<Link href="/app/cost/invoices" className="text-[12px] text-gold">{tx('Invoices')} →</Link>}>
        {cur ? <Columns items={months} /> : <Empty compact title={tx('No invoices')} text={tx('Monthly amounts appear here as invoices are entered.')} />}
      </Section>
      <Section title={tx('Purchase requisitions')} className="lg:col-span-4" action={<Link href="/app/requisitions" className="text-[12px] text-gold">{tx('Requisitions')} →</Link>}>
        {parts.some((p) => p.v) ? <Donut parts={parts} unit={tx('requisitions')} /> : <Empty compact title={tx('No requisitions')} text={tx('The breakdown appears here when the first requisition is opened.')} />}
      </Section>
      <Section title={tx('Frequently used')} className="lg:col-span-3">
        <ul className="grid gap-2">{shortcuts.map(([href, label]) => (
          <li key={href}><Link href={href} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5 text-[13px] transition hover:border-gold">{label}<ArrowRight size={14} className="text-gold" /></Link></li>))}</ul>
      </Section>
    </div>
  );
}
