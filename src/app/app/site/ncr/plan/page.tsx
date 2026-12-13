import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { NCR_BASE } from '@/lib/ncr';
import { locContext, signed } from '@/lib/ncr-server';
import { createNcr, savePin } from '../actions';
import PlanPin from './PlanPin';

/** ?loc=<lokasyon> → yeni NCR pinle açılır · ?ncr=<id>&back=detay → mevcut NCR'ın pini değişir. */
export default async function Plan({ searchParams }: { searchParams: { loc?: string; ncr?: string; back?: string } }) {
  const { supabase } = await requireActive();
  let locId = searchParams.loc ?? null, ncr: any = null;
  if (searchParams.ncr) {
    const { data } = await supabase.from('ncr').select('id, number, location_id, plan_id, pin_x, pin_y').eq('id', searchParams.ncr).maybeSingle();
    if (!data) notFound();
    ncr = data; locId = data.location_id;
  }
  if (!locId) return <div className="p-10 text-sm text-muted">Bu NCR bir QR lokasyonuna bağlı değil; plan için önce lokasyon seçin.</div>;
  const c = await locContext(supabase, locId);
  if (!c) notFound();
  const back = ncr ? `${NCR_BASE}/${ncr.id}?sekme=${searchParams.back ?? 'sohbet'}` : `${NCR_BASE}/lok/${c.me.qr_token}`;
  if (!c.plan) return (
    <div><PageHead title="Kat planı yok" kicker={c.path}><Link href={back} className="btn-ghost">Geri</Link></PageHead>
      <p className="p-4 sm:p-6 text-sm text-muted">Bu lokasyon ve üst katı için güncel plan yüklenmemiş. <Link href={`${NCR_BASE}/lokasyonlar?p=${c.me.project_id}`} className="text-gold">Plan yükle →</Link></p></div>);
  const [urls, { data: others }] = await Promise.all([
    signed(supabase, [c.plan.storage_path]),
    supabase.from('ncr').select('id, number, severity, pin_x, pin_y').eq('plan_id', c.plan.id).not('status', 'in', '(closed,void)').not('pin_x', 'is', null),
  ]);
  const pins = (others ?? []).filter((o) => o.id !== ncr?.id).map((o) => ({ x: Number(o.pin_x), y: Number(o.pin_y), label: o.number, sev: o.severity }));
  return (
    <div>
      <PageHead title={`${c.me.name} · yerini işaretle`} kicker={`${c.plan.title} · Rev. ${c.plan.rev}`}>
        <Link href={back} className="btn-ghost">Geri</Link>
      </PageHead>
      <div className="mx-auto max-w-3xl p-6">
        <PlanPin
          src={urls[c.plan.storage_path]}
          pins={pins}
          init={ncr?.pin_x != null && ncr.plan_id === c.plan.id ? { x: Number(ncr.pin_x), y: Number(ncr.pin_y) } : null}
          action={ncr ? savePin : createNcr}
          hidden={ncr ? { ncr_id: ncr.id, plan_id: c.plan.id, back: searchParams.back ?? 'sohbet' } : { location_id: c.me.id, plan_id: c.plan.id }}
          submitLabel={ncr ? 'Pini kaydet' : 'Pini onayla ve NCR aç'}
        />
        {!ncr && <form action={createNcr} className="mt-2"><input type="hidden" name="location_id" value={c.me.id} /><button className="btn-ghost w-full">Pinsiz devam</button></form>}
        <p className="mt-3 text-[12px] text-muted">Pin, plan revizyonuyla birlikte saklanır. Yeni revizyon yüklenince eski pinler eski revizyonda görünür.</p>
      </div>
    </div>
  );
}
