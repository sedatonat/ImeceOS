import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { createVoyage } from '../actions';

export default async function Seferler() {
  const { supabase } = await requireActive();
  const { data: list } = await supabase.from('voyages').select('*, consignments(count), shipments(count), containers(count)').order('created_at', { ascending: false });
  return (
    <div>
      <PageHead title="Seferler" kicker="Sefer → konşimento → gümrük · konteyner · sefer maliyeti dağıtımı">
        <Link href="/app/shipments" className="btn-ghost">Sevkiyatlar</Link>
        <Link href="/app/tracking" className="btn-ghost">Araç takibi</Link>
        <a href="#yeni-sefer" className="btn-gold">+ Yeni sefer</a>
      </PageHead>
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid content-start gap-3 md:grid-cols-2">
          {(list ?? []).map((v: any) => (
            <Link key={v.id} href={`/app/shipments/voyages/${v.id}`} className="card block p-4 transition hover:-translate-y-0.5 hover:border-layer/60">
              <div className="flex items-center gap-2"><span className="code text-gold">{v.name}</span><span className="flex-1" /><span className="chip">{v.shipments?.[0]?.count ?? 0} sevkiyat</span></div>
              <p className="mt-1 truncate text-[14px] font-medium">{v.description}</p>
              <div className="mt-3 flex items-center gap-2 text-[12px]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-gold" /><span className="truncate">{[v.origin_city, v.origin_country].filter(Boolean).join(', ') || '—'}</span>
                <span className="h-px flex-1 border-t border-dashed border-border" />
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-ok" /><span className="truncate">{[v.dest_city, v.dest_country].filter(Boolean).join(', ') || '—'}</span>
              </div>
              <p className="mt-3 flex gap-3 text-[11px] text-muted"><span>{v.consignments?.[0]?.count ?? 0} konşimento</span><span>{v.containers?.[0]?.count ?? 0} konteyner</span></p>
            </Link>))}
          {!list?.length && <div className="card md:col-span-2"><Empty title="Henüz sefer yok" text="Sefer; bir ya da birden çok sevkiyatın birlikte taşındığı fiziksel yolculuktur." /></div>}
        </div>
        <section id="yeni-sefer" className="card h-fit p-4 xl:sticky xl:top-4"><p className="text-[14px] font-semibold">Yeni sefer</p>
          <form action={createVoyage} className="mt-3 grid gap-3">
            <Field label="Tanım" required><input name="description" required className="input" /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="Çıkış ülke"><input name="origin_country" className="input" /></Field><Field label="Çıkış şehir"><input name="origin_city" className="input" /></Field></div>
            <div className="grid grid-cols-2 gap-2"><Field label="Varış ülke"><input name="dest_country" className="input" /></Field><Field label="Varış şehir"><input name="dest_city" className="input" /></Field></div>
            <Field label="Not"><textarea name="remarks" rows={2} className="input" /></Field>
            <button className="btn-gold">Oluştur</button></form></section>
      </div>
    </div>
  );
}
