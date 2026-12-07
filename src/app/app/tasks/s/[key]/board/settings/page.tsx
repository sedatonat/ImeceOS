import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireActive } from '@/lib/session';
import type { Space } from '@/lib/tasks';
import { BOARD_TABS, CARD_COLORS, CARD_FIELDS, HIDE_DONE, SWIMLANES, WEEKDAYS } from '@/lib/tasks';
import { canEditBoard, loadBoard, loadCatalog, loadPeople } from '@/lib/tasks-server';
import { saveBoard } from '../../../../actions';
import { Flash, NotInstalled } from '../../../../ui';
import { ColumnsEditor, RowsEditor } from './Editors';

export const dynamic = 'force-dynamic';

/** Pano ayarları (Jira: Board settings): Ayrıntılar · Çalışma günleri · Tahmin · Kolonlar · Kulvarlar · Kart renkleri · Kart düzeni · Hızlı filtreler. */
export default async function BoardSettings({ params, searchParams }: { params: { key: string }; searchParams: { tab?: string; ok?: string; err?: string } }) {
  const { supabase, user, profile } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const { data: space } = await supabase.from('tm_spaces').select('*').eq('key', decodeURIComponent(params.key).toUpperCase()).maybeSingle();
  if (!space) notFound();
  const sp = space as Space;
  const b = await loadBoard(supabase, sp.id);
  if (!b) return <div className="p-10 text-sm text-muted">Pano tabloları henüz kurulmadı: <code>0027_tasks_boards.sql</code>.</div>;
  const tab = BOARD_TABS.some((t) => t[0] === searchParams.tab) ? searchParams.tab! : 'details';
  const [can, { P, people }, { data: cnt }] = await Promise.all([
    canEditBoard(supabase, b, sp, user.id, profile.role),
    loadPeople(supabase),
    supabase.from('tm_items').select('status').eq('space_id', sp.id).is('archived_at', null).limit(20000),
  ]);
  const ro = !can;
  const here = `/app/tasks/s/${sp.key}/board/settings?tab=${tab}`;
  const n = (code: string) => (cnt ?? []).filter((x: any) => x.status === code).length;
  const Save = () => (can ? <button className="btn-gold mt-4">Kaydet</button> : <p className="mt-4 text-[12px] text-muted">Salt okunur: pano ayarını pano yöneticisi, alan lideri ya da site yöneticisi değiştirir.</p>);

  return (
    <div className="flex min-h-[calc(100vh-49px)] min-w-0">
      <nav className="w-56 shrink-0 border-r border-border bg-side/40 p-3 text-[13px]">
        <Link href={`/app/tasks/s/${sp.key}`} className="flex items-center gap-2 font-semibold hover:text-gold"><ArrowLeft size={14} />Pano ayarları</Link>
        <p className="mb-3 mt-2 truncate px-1 text-[12px] text-muted">{b.name}</p>
        {BOARD_TABS.map(([k, l]) => <Link key={k} href={`/app/tasks/s/${sp.key}/board/settings?tab=${k}`} className={`mb-0.5 block rounded-md px-2 py-1.5 ${tab === k ? 'bg-gold text-on-gold' : 'hover:bg-surface'}`}>{l}</Link>)}
      </nav>
      <div className="min-w-0 flex-1 px-6 py-5">
        <p className="text-[12px] text-muted"><Link href="/app/tasks/spaces" className="hover:text-ink">Alanlar</Link> / <Link href={`/app/tasks/s/${sp.key}`} className="hover:text-ink">{sp.name}</Link></p>
        <h1 className="mt-1 text-[22px] font-semibold">{b.name} ayarları</h1>
        <Flash sp={searchParams} />
        <form action={saveBoard} className="mt-4 max-w-5xl">
          <input type="hidden" name="id" value={b.id} /><input type="hidden" name="tab" value={tab} /><input type="hidden" name="back" value={here} />

          {tab === 'details' && <>
            <h2 className="text-[17px] font-semibold">Genel ayarlar</h2>
            <div className="mt-3 grid max-w-lg gap-3">
              <label className="block"><span className="label">Pano adı *</span><input name="name" defaultValue={b.name} disabled={ro} className="input" /></label>
              <div><span className="label">Yöneticiler *</span>
                <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-border p-2 text-[13px]">{people.map((p) => <label key={p.id} className="flex items-center gap-2"><input type="checkbox" name="admins" value={p.id} defaultChecked={b.admins.includes(p.id)} disabled={ro} />{p.name}</label>)}</div></div>
              <p className="text-[13px]"><span className="label">Konum</span>{sp.key} · {sp.name}</p>
            </div>
            <h2 className="mt-6 text-[17px] font-semibold">Pano filtresi</h2>
            <p className="mt-1 text-[13px] text-muted">Panoda hangi işlerin görüneceğini belirleyen sorgu (TQL). Bir ya da birden fazla alanı kapsayabilir: <code>space IN (IST01-PRC, IST01-SITE)</code>.</p>
            <textarea name="filter" defaultValue={b.filter} rows={2} disabled={ro} className="input mt-2 max-w-3xl font-mono text-[13px]" />
            {!/\bspace\b/i.test(b.filter) && <p className="mt-2 max-w-3xl rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-[13px]">Filtrede alan yok: tüm alanlardaki işler taranır; pano yavaşlar. Sorguya <code>space = {sp.key}</code> ekleyin.</p>}
            <p className="mt-2 text-[12px]"><Link className="text-gold" href={`/app/tasks/search?q=${encodeURIComponent(b.filter)}`}>Sorguyu iş aramada aç →</Link></p>
          </>}

          {tab === 'working-days' && <>
            <h2 className="text-[17px] font-semibold">Çalışma günleri</h2>
            <p className="mt-1 text-[13px] text-muted">Saat dilimi, standart çalışma günleri ve tatiller. Raporlarda ve süre hesaplarında kullanılır.</p>
            <label className="mt-3 block max-w-xs"><span className="label">Saat dilimi</span><select name="tz" defaultValue={b.working_days.tz} disabled={ro} className="input">{['Europe/Istanbul', 'Europe/Moscow', 'Asia/Dubai', 'Asia/Baku', 'Asia/Almaty', 'Europe/Berlin', 'Europe/London', 'UTC'].map((z) => <option key={z}>{z}</option>)}</select></label>
            <p className="label mt-4">Standart çalışma günleri</p>
            <div className="grid max-w-xs grid-cols-2 gap-1 text-[13px]">{WEEKDAYS.map(([d, l]) => <label key={d} className="flex items-center gap-2"><input type="checkbox" name="days" value={d} defaultChecked={b.working_days.days.includes(Number(d))} disabled={ro} />{l}</label>)}</div>
            <label className="mt-4 block max-w-md"><span className="label">Çalışılmayan günler (YYYY-AA-GG, boşluk ya da virgülle)</span><textarea name="off" rows={3} defaultValue={b.working_days.off.join(' ')} disabled={ro} className="input font-mono text-[13px]" /></label>
          </>}

          {tab === 'estimation' && <>
            <h2 className="text-[17px] font-semibold">Tahmin</h2>
            <p className="mt-1 text-[13px] text-muted">İşlerin büyüklüğü neyle tahmin edilir. Raporlarda iş sayısı yerine bu değer toplanır.</p>
            <select name="estimation" defaultValue={b.estimation} disabled={ro} className="input mt-3 w-72"><option value="none">Yok (iş sayısı)</option><option value="time">Süre (saat · orijinal tahmin)</option></select>
          </>}

          {tab === 'columns' && <>
            <h2 className="text-[17px] font-semibold">Kolonlar ve statüler</h2>
            <p className="mt-1 text-[13px] text-muted">Kolonlar ve statüler işlerin panoda nasıl ilerlediğini tanımlar. Statüler iş akışından gelir; yeni statü yalnız yönetici tarafından iş akışı düzenleyicisinde eklenir.</p>
            <div className="mt-4"><ColumnsEditor initial={b.columns} constraint={b.constraint_type} readOnly={ro}
              statuses={cat.statuses.map((s) => ({ code: s.code, name: s.name, category: s.category, count: n(s.code) }))} /></div>
            <label className="mt-4 block max-w-xs"><span className="label">Bitmiş işleri panodan düşür</span><select name="hide_done_days" defaultValue={b.hide_done_days} disabled={ro} className="input">{HIDE_DONE.map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select></label>
          </>}

          {tab === 'swimlanes' && <>
            <h2 className="text-[17px] font-semibold">Kulvarlar</h2>
            <p className="mt-1 text-[13px] text-muted">İşleri panoda yatay şeritlere ayırır. Bu ayar herkes için geçerlidir; kullanıcı kendi görünümünde “Grupla” ile değiştirebilir.</p>
            <div className="mt-3 max-w-xl space-y-1.5 text-[13px]">{SWIMLANES.map(([k, l, d]) => <label key={k} className="flex items-start gap-2"><input type="radio" name="swimlane" value={k} defaultChecked={b.swimlane === k} disabled={ro} className="mt-1" /><span><span className="font-medium">{l}</span><span className="block text-[12px] text-muted">{d}</span></span></label>)}</div>
            <p className="label mt-5">Sorgu kulvarları (yöntem “Sorgu” ise)</p>
            <RowsEditor name="swimlane_queries" initial={b.swimlane_queries} cols={[['name', 'Ad', 'Acil'], ['tql', 'TQL', 'priority = highest']]} readOnly={ro} />
          </>}

          {tab === 'card-colors' && <>
            <h2 className="text-[17px] font-semibold">Kart renkleri</h2>
            <p className="mt-1 text-[13px] text-muted">Kartın sol kenarı seçilen ölçüte göre renklenir.</p>
            <select name="card_color" defaultValue={b.card_color} disabled={ro} className="input mt-3 w-72">{CARD_COLORS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <p className="label mt-5">Sorgu renkleri (yöntem “Sorgu” ise; ilk uyan renk geçerli)</p>
            <RowsEditor name="card_colors" initial={b.card_colors} cols={[['color', 'Renk', ''], ['tql', 'TQL', 'due < now()']]} readOnly={ro} />
          </>}

          {tab === 'card-layout' && <>
            <h2 className="text-[17px] font-semibold">Kart düzeni</h2>
            <p className="mt-1 text-[13px] text-muted">Kartta özet, iş tipi, anahtar ve atanan her zaman görünür. En fazla üç ek alan seçin.</p>
            <div className="mt-3 grid max-w-md grid-cols-2 gap-1 text-[13px]">{CARD_FIELDS.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="card_fields" value={k} defaultChecked={b.card_fields.includes(k)} disabled={ro} />{l}</label>)}</div>
            <label className="mt-5 flex items-center gap-2 text-[13px]"><input type="checkbox" name="days_in_column" defaultChecked={b.days_in_column} disabled={ro} /><span><span className="font-medium">Kolonda geçen gün</span><span className="block text-[12px] text-muted">Kartta, işin bu kolonda kaç gündür beklediğini noktalarla gösterir; yavaş ilerleyen işler görünür olur.</span></span></label>
          </>}

          {tab === 'quick-filters' && <>
            <h2 className="text-[17px] font-semibold">Hızlı filtreler</h2>
            <p className="mt-1 text-[13px] text-muted">Panodaki “Filtre” menüsünde görünen hazır süzgeçler. Seçilenler VE ile birleşir. Örnek: <code>assignee = currentUser()</code>, <code>updated &gt;= -1d</code>, <code>due &lt; now()</code>.</p>
            <div className="mt-3"><RowsEditor name="quick_filters" initial={b.quick_filters.map((q) => ({ name: q.name, tql: q.tql, description: q.description ?? '' }))} cols={[['name', 'Ad', 'Geciken'], ['tql', 'TQL', 'due < now()'], ['description', 'Açıklama', '']]} readOnly={ro} /></div>
          </>}

          <Save />
        </form>
        <p className="mt-8 text-[11px] text-muted">Yöneticiler: {b.admins.map((a) => P[a] ?? a).join(', ') || '—'}</p>
      </div>
    </div>
  );
}
