import { tx } from '@/lib/tx';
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
      <PageHead title={tx('Voyages')} kicker={tx('Voyage → bill of lading → customs · container · voyage cost distribution')}>
        <Link href="/app/shipments" className="btn-ghost">{tx('Shipments')}</Link>
        <Link href="/app/tracking" className="btn-ghost">{tx('Vehicle tracking')}</Link>
        <a href="#yeni-sefer" className="btn-gold">+ {tx('New voyage')}</a>
      </PageHead>
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid content-start gap-3 md:grid-cols-2">
          {(list ?? []).map((v: any) => (
            <Link key={v.id} href={`/app/shipments/voyages/${v.id}`} className="card block p-4 transition hover:-translate-y-0.5 hover:border-layer/60">
              <div className="flex items-center gap-2"><span className="code text-gold">{v.name}</span><span className="flex-1" /><span className="chip">{tx('{n} shipments', { n: v.shipments?.[0]?.count ?? 0 })}</span></div>
              <p className="mt-1 truncate text-[14px] font-medium">{v.description}</p>
              <div className="mt-3 flex items-center gap-2 text-[12px]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-gold" /><span className="truncate">{[v.origin_city, v.origin_country].filter(Boolean).join(', ') || '—'}</span>
                <span className="h-px flex-1 border-t border-dashed border-border" />
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-ok" /><span className="truncate">{[v.dest_city, v.dest_country].filter(Boolean).join(', ') || '—'}</span>
              </div>
              <p className="mt-3 flex gap-3 text-[11px] text-muted"><span>{tx('{n} bills of lading', { n: v.consignments?.[0]?.count ?? 0 })}</span><span>{tx('{n} containers', { n: v.containers?.[0]?.count ?? 0 })}</span></p>
            </Link>))}
          {!list?.length && <div className="card md:col-span-2"><Empty title={tx('No voyages yet')} text={tx('A voyage is the physical journey on which one or more shipments are carried together.')} /></div>}
        </div>
        <section id="yeni-sefer" className="card h-fit p-4 xl:sticky xl:top-4"><p className="text-[14px] font-semibold">{tx('New voyage')}</p>
          <form action={createVoyage} className="mt-3 grid gap-3">
            <Field label={tx('Item name')} required><input name="description" required className="input" /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label={tx('Origin country')}><input name="origin_country" className="input" /></Field><Field label={tx('Origin city')}><input name="origin_city" className="input" /></Field></div>
            <div className="grid grid-cols-2 gap-2"><Field label={tx('Destination country')}><input name="dest_country" className="input" /></Field><Field label={tx('Destination city')}><input name="dest_city" className="input" /></Field></div>
            <Field label={tx('Note')}><textarea name="remarks" rows={2} className="input" /></Field>
            <button className="btn-gold">{tx('Create')}</button></form></section>
      </div>
    </div>
  );
}
