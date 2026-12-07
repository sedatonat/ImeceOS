import Link from 'next/link';
import { addDays, todayTR, PRIORITY, TYPE_COLOR } from '@/lib/tasks';
import { fmtDateTime } from '@/lib/format';
import { Avatar, NotInstalled } from '../../../ui';
import { spaceData } from '../data';

export const dynamic = 'force-dynamic';

/** Alan özeti (Jira: Summary): son 7 gün, statü dağılımı, öncelik, iş tipleri, son hareketler. */
export default async function SpaceSummary({ params }: { params: { key: string } }) {
  const { supabase, cat, sp, items, P } = await spaceData(params.key);
  if (!cat.ok) return <NotInstalled />;
  const t = todayTR(), wk = addDays(t, -7);
  const ids = items.map((i) => i.id);
  const { data: hist } = ids.length ? await supabase.from('tm_history').select('item_id, actor_id, field, old_value, new_value, at').in('item_id', ids.slice(0, 1000)).order('at', { ascending: false }).limit(15) : { data: [] as any[] };
  const K = Object.fromEntries(items.map((i) => [i.id, i]));
  const done7 = items.filter((i) => i.resolved_at && i.resolved_at.slice(0, 10) >= wk).length;
  const upd7 = items.filter((i) => i.updated_at.slice(0, 10) >= wk).length;
  const new7 = items.filter((i) => i.created_at.slice(0, 10) >= wk).length;
  const soon = items.filter((i) => !i.resolved_at && i.due_date && i.due_date >= t && i.due_date <= addDays(t, 7)).length;
  const byStatus = cat.statuses.map((s) => ({ s, n: items.filter((i) => i.status === s.code).length })).filter((x) => x.n);
  const total = items.length || 1;
  const tone = (c: string) => (c === 'DONE' ? 'bg-ok' : c === 'IN_PROGRESS' ? 'bg-accent' : 'bg-muted');
  const q = (s: string) => `/app/tasks/search?q=${encodeURIComponent(`space = ${sp.key} AND ${s}`)}`;

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[[`${done7} tamamlandı`, 'son 7 günde', q('statusCategory = Done AND updated >= -7d')], [`${upd7} güncellendi`, 'son 7 günde', q('updated >= -7d')], [`${new7} oluşturuldu`, 'son 7 günde', q('created >= -7d')], [`${soon} yakında bitecek`, 'önümüzdeki 7 günde', q('statusCategory != Done AND due <= +7d AND due >= now()')]].map(([a, b, h]) => (
          <Link key={a} href={h} className="card block p-4 hover:border-gold/60"><p className="font-semibold">{a}</p><p className="text-[12px] text-muted">{b}</p></Link>))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <p className="font-semibold">Statü dağılımı</p><p className="text-[12px] text-muted">İşlerin statülere göre anlık görünümü. <Link href={`/app/tasks/s/${sp.key}/list`} className="text-gold">Tüm işler</Link></p>
          <div className="mt-3 flex h-3 overflow-hidden rounded">{byStatus.map((x) => <span key={x.s.code} className={tone(x.s.category)} style={{ width: `${(x.n / total) * 100}%`, opacity: 0.55 + 0.45 * (x.n / total) }} title={`${x.s.name}: ${x.n}`} />)}</div>
          <ul className="mt-3 space-y-1 text-[13px]">{byStatus.map((x) => <li key={x.s.code} className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-sm ${tone(x.s.category)}`} />{x.s.name}<span className="ml-auto text-muted">{x.n}</span></li>)}</ul>
          <p className="mt-2 text-[12px] text-muted">Toplam {items.length} iş</p>
        </section>
        <section className="card p-4">
          <p className="font-semibold">Son hareketler</p><p className="text-[12px] text-muted">Bu alandaki işlerde kim ne değiştirdi.</p>
          <ul className="mt-3 space-y-2 text-[13px]">{(hist ?? []).map((h: any, n: number) => { const i = K[h.item_id]; return (
            <li key={n} className="flex items-start gap-2"><Avatar name={P[h.actor_id ?? ''] ?? null} size={20} />
              <span className="min-w-0 flex-1"><b className="font-medium">{P[h.actor_id ?? ''] ?? 'Sistem'}</b> {h.field === 'status' ? <>statüyü <b className="font-medium">{cat.S[h.new_value]?.name ?? h.new_value}</b> yaptı</> : h.field === 'created' ? 'oluşturdu' : <>{h.field} alanını değiştirdi</>} · {i && <Link href={`/app/tasks/i/${i.key}`} className="text-gold">{i.key}</Link>} {i?.title}<span className="block text-[11px] text-muted">{fmtDateTime(h.at)}</span></span></li>); })}
            {!(hist ?? []).length && <li className="text-muted">Henüz hareket yok.</li>}</ul>
        </section>
        <section className="card p-4">
          <p className="font-semibold">Öncelik dağılımı</p>
          <div className="mt-3 flex h-36 items-end gap-4">{PRIORITY.map(([k, l]) => { const n = items.filter((i) => i.priority === k).length; const mx = Math.max(1, ...PRIORITY.map(([kk]) => items.filter((i) => i.priority === kk).length)); return (
            <div key={k} className="flex flex-1 flex-col items-center gap-1"><span className="text-[11px] text-muted">{n}</span><span className="w-full rounded-t bg-accent/70" style={{ height: `${(n / mx) * 100}px` }} /><span className="text-[12px]">{l}</span></div>); })}</div>
        </section>
        <section className="card p-4">
          <p className="font-semibold">İş tipleri</p>
          <ul className="mt-3 space-y-2 text-[13px]">{cat.types.map((ty) => ({ ty, n: items.filter((i) => i.type_code === ty.code).length })).filter((x) => x.n).map((x) => (
            <li key={x.ty.code} className="grid grid-cols-[140px_1fr_40px] items-center gap-2"><span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: TYPE_COLOR[x.ty.code] ?? '#888' }} />{x.ty.name}</span>
              <span className="h-2 rounded bg-surface-2"><span className="block h-2 rounded bg-gold/70" style={{ width: `${(x.n / total) * 100}%` }} /></span><span className="text-right text-muted">{Math.round((x.n / total) * 100)}%</span></li>))}</ul>
        </section>
      </div>
    </div>
  );
}
