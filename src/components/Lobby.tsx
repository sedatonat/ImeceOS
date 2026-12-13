import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { Columns, Donut, Empty, Section } from '@/components/ui';
import { money } from '@/lib/portfolio';

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export const SHORTCUTS: [string, string][] = [['/app/requisitions/new', 'Yeni satın alma talebi'], ['/app/warehouse/new', 'Ambar belgesi aç'], ['/app/site/daily', 'Günlük saha raporu'], ['/app/cost/payments', 'Ödeme listesi']];

/** Lobi şeridi: aylık fatura tutarı, talep dağılımı, sık kullanılanlar. Veri RLS ile kullanıcının gördüğü kadardır. */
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
  // Karışık para birimi toplanmaz: en çok kullanılan para birimi gösterilir.
  const n = new Map<string, number>();
  for (const i of good) n.set(i.currency, (n.get(i.currency) ?? 0) + 1);
  const cur = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const months = keys.map((k) => {
    const v = good.filter((i: any) => i.currency === cur && String(i.invoice_date).startsWith(k)).reduce((a: number, i: any) => a + Number(i.net_amount), 0);
    return { label: MONTHS[+k.slice(5) - 1], v, text: money(v, null) };
  });
  const parts = [
    { label: 'Onaylı', v: approved.count ?? 0, tone: 'ok' as const },
    { label: 'Onayda', v: waiting.count ?? 0, tone: 'warn' as const },
    { label: 'Taslak', v: draft.count ?? 0, tone: 'muted' as const },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Section title="Aylık fatura tutarı" sub={cur ? `Son 6 ay · ${cur}, KDV hariç` : 'Son 6 ay'} className="lg:col-span-5" action={<Link href="/app/cost/invoices" className="text-[12px] text-gold">Faturalar →</Link>}>
        {cur ? <Columns items={months} /> : <Empty compact title="Fatura yok" text="Fatura girildikçe aylık tutarlar burada görünür." />}
      </Section>
      <Section title="Satın alma talepleri" className="lg:col-span-4" action={<Link href="/app/requisitions" className="text-[12px] text-gold">Talepler →</Link>}>
        {parts.some((p) => p.v) ? <Donut parts={parts} unit="talep" /> : <Empty compact title="Talep yok" text="İlk talep açıldığında dağılım burada görünür." />}
      </Section>
      <Section title="Sık kullanılanlar" className="lg:col-span-3">
        <ul className="grid gap-2">{shortcuts.map(([href, label]) => (
          <li key={href}><Link href={href} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5 text-[13px] transition hover:border-gold">{label}<ArrowRight size={14} className="text-gold" /></Link></li>))}</ul>
      </Section>
    </div>
  );
}
