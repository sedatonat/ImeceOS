import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import type { Item } from '@/lib/tasks';
import { todayTR } from '@/lib/tasks';
import { fmtDate } from '@/lib/format';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import { closeDelegationTM, saveDelegationTM } from '../actions';
import { Field, Flash, NotInstalled, Row } from '../ui';

export const dynamic = 'force-dynamic';

/** Vekâlet (eski "İş devri (izin)"): devir süresince devredenin onay adımları vekile düşer; açık görevleri ve tekrar kuralları devir listesinde görünür. */
export default async function Personal({ searchParams }: { searchParams: { id?: string; ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const [{ data: dels }, { P, people }] = await Promise.all([
    supabase.from('delegations').select('*').order('start_date', { ascending: false }).limit(200),
    loadPeople(supabase),
  ]);
  const t = todayTR();
  const cur: any = (dels ?? []).find((d: any) => d.id === searchParams.id);
  const [{ data: open }, { data: rec }] = cur ? await Promise.all([
    supabase.from('tm_items').select('*').eq('assignee_id', cur.from_user).is('resolved_at', null).order('due_date', { nullsFirst: false }),
    supabase.from('tm_recurrences').select('id, title, freq').eq('assignee_id', cur.from_user).eq('active', true),
  ]) : [{ data: [] as any[] }, { data: [] as any[] }];

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas border-b border-border px-4 py-4 sm:px-6"><p className="text-[12px] text-muted">Ayarlar / Kişisel ayarlar</p><h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold">Vekâlet (izin · iş devri)</h1>
        <p className="mt-1 max-w-3xl text-[13px] text-muted">İzindeyken size düşecek onay adımları otomatik olarak vekile atanır. Açık işleriniz ve tekrar kurallarınız devir listesinde görünür. Bildirim tercihleri: <a href="/app/account/notifications" className="text-gold">Hesabım › Bildirimler</a>.</p></div>
      <Flash sp={searchParams} />
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <table className="tbl"><thead><tr><th>Devreden</th><th>Vekil</th><th>Aralık</th><th>Neden</th><th>Durum</th><th /></tr></thead>
            <tbody>{(dels ?? []).map((d: any) => { const live = d.status === 'active' && d.start_date <= t && d.end_date >= t; return (
              <tr key={d.id}><td><a href={`?id=${d.id}`} className="text-gold">{P[d.from_user] ?? '—'}</a></td><td>{P[d.to_user] ?? '—'}</td><td>{fmtDate(d.start_date)} – {fmtDate(d.end_date)}</td><td>{d.reason}</td>
                <td>{d.status === 'active' ? (live ? <span className="text-warn">Vekâlette</span> : d.end_date < t ? 'Süresi doldu' : 'Planlı') : d.status === 'done' ? 'Bitti' : 'İptal'}</td>
                <td>{d.status === 'active' && <form action={closeDelegationTM}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value="done" /><button className="text-[11px] underline">bitir</button></form>}</td></tr>); })}</tbody></table>
          {cur && (
            <section className="card p-4">
              <p className="kicker">Devir listesi · {P[cur.from_user]} → {P[cur.to_user]} · {fmtDate(cur.start_date)} – {fmtDate(cur.end_date)}</p>
              {cur.handover_note && <p className="mt-2 whitespace-pre-wrap text-[13px]">{cur.handover_note}</p>}
              <p className="mt-3 font-semibold">Açık görevler <span className="text-muted">{(open ?? []).length}</span></p>
              <ul className="divide-y divide-border/60">{((open ?? []) as Item[]).map((i) => <Row key={i.id} i={i} s={cat.S[i.status]} who={P[i.assignee_id ?? '']} />)}</ul>
              <p className="mt-3 font-semibold">Tekrar kuralları</p>
              <ul className="list-disc ps-5 text-[13px]">{(rec ?? []).map((r: any) => <li key={r.id}>{r.title}</li>)}</ul>
            </section>)}
        </div>
        <form action={saveDelegationTM} className="card h-fit space-y-3 p-4">
          <p className="font-semibold">Yeni vekâlet</p>
          <Field l="Devreden (izne çıkan) *"><select name="from_user" className="input"><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field l="Vekil *"><select name="to_user" className="input"><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l="Başlangıç *"><DateField name="start_date" className="input" /></Field><Field l="Bitiş *"><DateField name="end_date" className="input" /></Field></div>
          <Field l="Neden"><select name="reason" className="input"><option value="izin">Yıllık izin</option><option value="gorev">Görev / seyahat</option><option value="rapor">Rapor</option><option value="ayrilis">Ayrılış</option></select></Field>
          <Field l="Devir notu"><textarea name="handover_note" rows={5} className="input" /></Field>
          <button className="btn-gold w-full">Vekâleti başlat</button>
        </form>
      </div>
    </div>
  );
}
