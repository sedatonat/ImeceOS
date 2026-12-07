import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { TQL_EXAMPLES } from '@/lib/tasks';
import { loadPeople } from '@/lib/tasks-server';
import { deleteFilter, saveFilterV2, toggleStar } from '../actions';
import { Empty, Flash } from '../ui';

export const dynamic = 'force-dynamic';

/** Filtreler (Jira: Filters): kayıtlı sorgular; yıldızlılar sol panelde görünür. Varsayılan filtreler herkes için hazır. */
export default async function Filters({ searchParams }: { searchParams: { q?: string; ok?: string; err?: string; new?: string } }) {
  const { supabase, user } = await requireActive();
  const [{ data: fl }, { data: st }, { P }] = await Promise.all([
    supabase.from('tm_filters').select('*').order('name'),
    supabase.from('tm_stars').select('ref').eq('user_id', user.id).eq('kind', 'filter'),
    loadPeople(supabase),
  ]);
  const star = new Set((st ?? []).map((x: any) => x.ref));
  const ql = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const rows = (fl ?? []).filter((f: any) => !ql || f.name.toLocaleLowerCase('tr-TR').includes(ql));
  const defaults: [string, string][] = [
    ['Açık işlerim', 'assignee = currentUser() AND statusCategory != Done ORDER BY due'], ['Raporladıklarım', 'reporter = currentUser() ORDER BY created DESC'],
    ['Tüm işler', 'ORDER BY created DESC'], ['Açık işler', 'statusCategory != Done ORDER BY due'], ['Biten işler', 'statusCategory = Done ORDER BY updated DESC'],
    ['Son oluşturulan', 'created >= -7d ORDER BY created DESC'], ['Son güncellenen', 'updated >= -7d ORDER BY updated DESC'], ...TQL_EXAMPLES.slice(1),
  ];
  return (
    <div className="min-w-0 px-4 py-5 sm:px-6">
      <div className="flex items-center gap-3"><h1 className="tracking-[-0.01em] me-auto text-[22px] font-semibold">Filtreler</h1><Link href="/app/tasks/filters?new=1" className="btn-gold">Filtre oluştur</Link></div>
      <Flash sp={searchParams} />
      {searchParams.new && (
        <form action={saveFilterV2} className="card mt-4 grid max-w-3xl gap-3 p-4">
          <input type="hidden" name="back" value="/app/tasks/filters" />
          <label className="block"><span className="label">Ad *</span><input name="name" required className="input" /></label>
          <label className="block"><span className="label">Sorgu (TQL) *</span><input name="tql" required className="input font-mono text-[13px]" placeholder="space = IST01-PRC AND statusCategory != Done ORDER BY due" /></label>
          <label className="block"><span className="label">Açıklama</span><input name="description" className="input" /></label>
          <div className="flex flex-wrap items-center gap-4 text-[13px]"><label className="flex items-center gap-1.5"><input type="checkbox" name="shared" />Kuruluşla paylaş</label><label className="flex items-center gap-1.5"><input type="checkbox" name="star" defaultChecked />Yıldızla (sol panelde görünsün)</label><span className="flex-1" /><Link href="/app/tasks/filters" className="btn-ghost">Vazgeç</Link><button className="btn-gold">Kaydet</button></div>
        </form>)}
      <form className="mt-4"><input name="q" defaultValue={searchParams.q ?? ''} placeholder="Filtrelerde ara" className="input w-64" /></form>
      <div className="mt-3 overflow-x-auto">
        {rows.length ? <table className="tbl min-w-[760px]"><thead><tr><th className="w-8" /><th>Ad</th><th>Sahip</th><th>Görenler</th><th>Sorgu</th><th /></tr></thead>
          <tbody>{rows.map((f: any) => (
            <tr key={f.id}>
              <td><form action={toggleStar}><input type="hidden" name="kind" value="filter" /><input type="hidden" name="ref" value={f.id} /><input type="hidden" name="back" value="/app/tasks/filters" /><button className={star.has(f.id) ? 'text-gold' : 'text-muted hover:text-ink'} title={star.has(f.id) ? 'Yıldızı kaldır' : 'Yıldızla'}>{star.has(f.id) ? '★' : '☆'}</button></form></td>
              <td><Link href={`/app/tasks/search?filter=${f.id}`} className="font-medium text-gold">{f.name}</Link>{f.description && <span className="block text-[11px] text-muted">{f.description}</span>}</td>
              <td className="text-[13px]">{P[f.owner_id] ?? '—'}</td><td className="text-[13px]">{f.shared ? 'Kuruluşum' : 'Özel'}</td>
              <td className="max-w-md truncate font-mono text-[12px] text-muted">{f.tql}</td>
              <td className="text-end">{f.owner_id === user.id && <form action={deleteFilter}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value="/app/tasks/filters" /><button className="text-[12px] text-muted underline">sil</button></form>}</td></tr>))}</tbody></table>
          : <Empty t="Kayıtlı filtre yok. İş ara sayfasında sorguyu yazıp “Filtreyi kaydet” deyin." />}
      </div>
      <h2 className="mt-8 text-[16px] font-semibold">Varsayılan filtreler</h2>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{defaults.map(([l, q]) => <li key={l}><Link href={`/app/tasks/search?q=${encodeURIComponent(q)}`} className="block rounded-md border border-border px-3 py-2 text-[13px] hover:border-layer/60">{l}<span className="block truncate font-mono text-[11px] text-muted">{q}</span></Link></li>)}</ul>
    </div>
  );
}
