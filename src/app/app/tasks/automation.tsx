import Link from 'next/link';
import { requireActive } from '@/lib/session';
import type { Item, Space } from '@/lib/tasks';
import { FREQ, WEEKDAYS, addDays, freqText, todayTR } from '@/lib/tasks';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import { recurrenceRunNow, recurrenceToggle, saveRecurrence } from './actions';
import { Empty, Field, KeyLink, NotInstalled, StatusPill } from './ui';

/** Tekrar eden görevler: tekrar görevin bir özelliğidir, durum değil (ayrı durum ve otomasyonların yerine).
 *  Kural zamanı gelince görev açar (cron /api/cron/tasks). Uyum = son 8 haftada açılanların zamanında kapanma oranı. */
export default async function Automation({ searchParams, spaceId, base }: { searchParams: { ok?: string; err?: string; id?: string }; spaceId?: string; base: string }) {
  const { supabase } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const from = addDays(todayTR(), -56);
  const [{ data: rr }, { data: sp }, { P, people }, { data: its }] = await Promise.all([
    (spaceId ? supabase.from('tm_recurrences').select('*').eq('space_id', spaceId) : supabase.from('tm_recurrences').select('*')).order('title'),
    supabase.from('tm_spaces').select('id, key, name').is('archived_at', null).order('key'),
    loadPeople(supabase),
    supabase.from('tm_items').select('id, key, recurrence_id, status, resolution, resolved_at, due_date, start_date').not('recurrence_id', 'is', null).gte('start_date', from).order('start_date', { ascending: false }).limit(10000),
  ]);
  const SP = Object.fromEntries(((sp ?? []) as Space[]).map((s) => [s.id, s]));
  const runs = (its ?? []) as Item[];
  const comp = (id: string) => {
    const x = runs.filter((i) => i.recurrence_id === id && i.due_date && i.due_date < todayTR());
    const ok = x.filter((i) => i.resolution === 'done' && i.resolved_at && i.resolved_at.slice(0, 10) <= (i.due_date ?? '')).length;
    return { n: x.length, ok, pct: x.length ? Math.round((ok / x.length) * 100) : null, last: runs.find((i) => i.recurrence_id === id) };
  };
  const cur: any = (rr ?? []).find((r: any) => r.id === searchParams.id);

  return (
    <div className="min-w-0">
      <h2 className="text-[17px] font-semibold">Otomasyon · tekrar eden görevler</h2>
      <p className="mt-1 max-w-3xl text-[13px] text-muted">Her kural zamanı gelince alanda yeni görev açar (checklist dahil). Zamanlayıcı her saat başı 5 geçe çalışır. “Yapılmadı” geçişi gerekçe ister.</p>
      <div className="mt-4 grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="overflow-x-auto">
          {(rr ?? []).length ? <table className="tbl min-w-[760px]"><thead><tr><th>Kural</th><th>Sıklık</th><th>Alan</th><th>Atanan</th><th>Son görev</th><th className="text-end">Uyum · 8 hafta</th><th /></tr></thead>
            <tbody>{(rr ?? []).map((r: any) => { const c = comp(r.id); return (
              <tr key={r.id} className={r.active ? '' : 'opacity-50'}>
                <td><Link href={`${base}${base.includes('?') ? '&' : '?'}id=${r.id}`} className="hover:text-gold">{r.title}</Link>{r.checklist?.length ? <span className="ms-1 text-[11px] text-muted">· {r.checklist.length} madde</span> : null}<span className="block text-[11px] text-muted">{r.mode === 'on_complete' ? 'Tamamlanınca yenisi' : 'Takvime göre'}</span></td>
                <td className="text-[12px]">{freqText(r)}</td>
                <td><span className="font-mono text-[12px]">{SP[r.space_id]?.key}</span></td>
                <td className="text-[12px]">{P[r.assignee_id] ?? '—'}</td>
                <td>{c.last ? <span className="inline-flex items-center gap-1.5"><KeyLink k={c.last.key} /><StatusPill s={cat.S[c.last.status]} /></span> : <span className="text-[12px] text-muted">—</span>}</td>
                <td className="min-w-[140px] text-end text-[12px]">{c.pct == null ? '—' : <>{c.pct}% <span className="text-muted">({c.ok}/{c.n})</span><div className="mt-1 h-1.5 rounded bg-surface-2"><div className={`h-1.5 rounded ${c.pct >= 90 ? 'bg-ok' : c.pct >= 75 ? 'bg-warn' : 'bg-danger'}`} style={{ width: `${c.pct}%` }} /></div></>}</td>
                <td className="whitespace-nowrap text-end">
                  <form action={recurrenceRunNow} className="inline"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={base} /><button className="text-[11px] text-gold underline">şimdi aç</button></form>{' '}
                  <form action={recurrenceToggle} className="inline"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={base} /><input type="hidden" name="active" value={r.active ? '0' : '1'} /><button className="text-[11px] text-muted underline">{r.active ? 'durdur' : 'başlat'}</button></form>
                </td>
              </tr>); })}</tbody></table> : <Empty t="Tekrar kuralı yok." />}
        </div>
        <form action={saveRecurrence} className="card h-fit space-y-3 p-4">
          <p className="font-semibold">{cur ? 'Kuralı düzenle' : 'Yeni kural'}</p>
          {cur && <input type="hidden" name="id" value={cur.id} />}<input type="hidden" name="back" value={base} />
          <Field l="Alan *"><select name="space_id" defaultValue={cur?.space_id ?? spaceId ?? ''} required className="input"><option value="">Seçin</option>{(sp ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.key} · {s.name}</option>)}</select></Field>
          <Field l="Başlık *"><input name="title" defaultValue={cur?.title ?? ''} required className="input" placeholder="Haftalık satın alma durum raporu" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field l="Tip"><select name="type_code" defaultValue={cur?.type_code ?? 'TSK'} className="input">{cat.types.filter((t) => t.level === 0).map((t) => <option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}</select></Field>
            <Field l="Atanan"><select name="assignee_id" defaultValue={cur?.assignee_id ?? ''} className="input"><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field l="Sıklık"><select name="freq" defaultValue={cur?.freq ?? 'daily'} className="input">{FREQ.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field l="Saat"><input name="at_time" defaultValue={cur?.at_time ?? '08:00'} className="input" /></Field>
          </div>
          <div><span className="label">Günler (günlük / haftalık)</span><div className="flex flex-wrap gap-2 text-[13px]">{WEEKDAYS.map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="wd" value={k} defaultChecked={(cur?.weekdays ?? '12345').includes(k)} />{l}</label>)}</div></div>
          <div className="grid grid-cols-2 gap-2">
            <Field l="Termin (açılıştan gün)"><input name="due_days" type="number" min={0} defaultValue={cur?.due_days ?? 0} className="input" /></Field>
            <Field l="Mod"><select name="mode" defaultValue={cur?.mode ?? 'on_schedule'} className="input"><option value="on_schedule">Takvime göre</option><option value="on_complete">Tamamlanınca yenisi</option></select></Field>
          </div>
          <Field l="Checklist (satır başına)"><textarea name="checklist" rows={4} defaultValue={(cur?.checklist ?? []).join('\n')} className="input" /></Field>
          <Field l="Açıklama (amaç, yapılışı, kanıt)"><textarea name="description" rows={3} defaultValue={cur?.description ?? ''} className="input" /></Field>
          <button className="btn-gold w-full">{cur ? 'Kaydet' : 'Kural ekle'}</button>
          {cur && <Link href={base} className="block text-center text-[12px] text-muted underline">yeni kural</Link>}
        </form>
      </div>
    </div>
  );
}
