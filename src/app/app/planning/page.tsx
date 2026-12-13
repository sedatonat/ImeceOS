import Link from 'next/link';
import { Activity, AlertTriangle, CalendarClock, Gauge, Route, TrendingUp } from 'lucide-react';
import DateField from '@/components/DateField';
import Tabs from '@/components/Tabs';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Pill, Section, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { rateFn } from '@/lib/cost';
import { fmtDate, fmtNum } from '@/lib/format';
import { actualProject, addDays, cpm, diffDays, earnedValue, isLate, plannedProject, predText, sCurve, varianceDays, type CpmResult } from '@/lib/schedule';
import { computeDates, createSchedule, deleteActivity, deleteSchedule, importSchedule, saveActivity, saveProgress, setBaseline } from './actions';
import { Gantt, SCurve } from './charts';

type SP = { p?: string; s?: string; sekme?: string; f?: string; q?: string };
const F: [string, string][] = [['', 'Tümü'], ['todo', 'Başlamadı'], ['wip', 'Sürüyor'], ['done', 'Bitti'], ['late', 'Geciken'], ['crit', 'Kritik yol']];

/** İş programı (sade): WBS / aktivite, bağımlılık, kritik yol, Gantt, baz plan, haftalık ilerleme, S-eğrisi, kazanılmış değer, içe aktarma. */
export default async function Planlama({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive();
  const { data: orgId } = await supabase.rpc('current_org');
  const perm = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: orgId, p_key: k })).data;
  const [{ data: projects }, canCreate, canEdit, canProg, canDel] = await Promise.all([
    supabase.from('projects').select('id, job_no, name, is_active').order('job_no'),
    perm('saha.pl_schedules.create'), perm('saha.pl_schedules.change'), perm('saha.pl_progress.create'), perm('saha.pl_schedules.delete'),
  ]);
  const pid = sp.p ?? projects?.find((x) => x.is_active)?.id ?? projects?.[0]?.id ?? '';
  const { data: schedules } = pid ? await supabase.from('pl_schedules').select('*').eq('project_id', pid).order('created_at') : { data: [] as any[] };
  const sch = (schedules ?? []).find((x) => x.id === sp.s) ?? (schedules ?? [])[0];
  const tab = ['program', 'ilerleme', 'aktar'].includes(sp.sekme ?? '') ? sp.sekme! : sch ? 'program' : 'aktar';
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: acts0 }, { data: links0 }] = sch
    ? await Promise.all([
      supabase.from('pl_activities').select('*').eq('schedule_id', sch.id).order('sort').order('code').limit(3000),
      supabase.from('pl_links').select('*').eq('schedule_id', sch.id).limit(10000),
    ])
    : [{ data: [] as any[] }, { data: [] as any[] }];
  const acts = acts0 ?? [], links = links0 ?? [];
  const codeOf = new Map(acts.map((a) => [a.id, a.code]));
  const predsOf = (id: string) => links.filter((l) => l.succ_id === id).map((l) => predText({ code: codeOf.get(l.pred_id) ?? '?', type: l.link_type, lag: l.lag_days })).join(', ');
  let net: CpmResult | null = null, netErr = '';
  try { net = acts.length ? cpm(acts.map((a) => ({ id: a.id, code: a.code, start: a.start_date, finish: a.finish_date, duration: a.duration })), links.map((l) => ({ pred: l.pred_id, succ: l.succ_id, type: l.link_type, lag: l.lag_days }))) : null; }
  catch (e: any) { netErr = e.message; }
  const crit = (id: string) => !!net?.rows.get(id)?.critical;
  const P = acts.map((a) => ({ id: a.id, weight: a.weight, start: a.start_date, finish: a.finish_date, bl_start: a.bl_start, bl_finish: a.bl_finish, progress: a.progress }));
  const actual = actualProject(P), planned = plannedProject(P, today);
  const late = acts.filter((a) => isLate({ start: a.start_date, finish: a.finish_date, progress: a.progress }, today));
  const lateCrit = late.filter((a) => crit(a.id));
  const hasBl = acts.some((a) => a.bl_finish);

  // Süzgeç: durum sekmesi + arama
  const st = (a: any) => (Number(a.progress) >= 100 ? 'done' : Number(a.progress) > 0 ? 'wip' : 'todo');
  const needle = sp.q?.toLocaleLowerCase('tr-TR').trim();
  const match = (a: any) => !needle || `${a.code} ${a.name} ${a.responsible ?? ''} ${a.wps_code ?? ''}`.toLocaleLowerCase('tr-TR').includes(needle);
  const inTab = (a: any, k: string) => !k || (k === 'late' ? late.includes(a) : k === 'crit' ? crit(a.id) : st(a) === k);
  const rows = acts.filter((a) => match(a) && inTab(a, sp.f ?? ''));
  const href = (patch: Partial<SP>) => { const u = new URLSearchParams(); Object.entries({ p: pid, s: sch?.id, sekme: tab, f: sp.f, q: sp.q, ...patch }).forEach(([k, v]) => v && u.set(k, v)); return `/app/planning?${u}`; };
  const chips = [
    sp.f ? { label: <>Durum: {F.find(([k]) => k === sp.f)?.[1]}</>, href: href({ f: undefined }) } : null,
    sp.q ? { label: <>“{sp.q}”</>, href: href({ q: undefined }) } : null,
  ].filter(Boolean) as { label: any; href: string }[];
  const H = ({ n, v }: { n: string; v?: string | null }) => <input type="hidden" name={n} value={v ?? ''} />;
  const proj = (projects ?? []).find((x) => x.id === pid);

  return (
    <div>
      <PageHead title="İş programı" kicker="Planlama · WBS, bağımlılık, kritik yol, ilerleme"
        sub="Aktivite ve bağımlılıklar (FS / SS / FF + gecikme) girilir; kritik yol ileri ve geri geçişle hesaplanır. Baz plan alınınca sapma gün olarak görünür. Haftalık kümülatif ilerleme ağırlıklı proje ilerlemesini ve S-eğrisini verir.">
        {sch && canEdit && <form action={setBaseline}><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><button className="btn-ghost">Baz plan al</button></form>}
        {sch && <Link href={href({ sekme: 'aktar' })} className="btn-ghost">İçe aktar</Link>}
        {sch && canEdit && <Link href={href({ sekme: 'program' }) + '#yeni'} className="btn-gold">+ Aktivite</Link>}
      </PageHead>

      <div className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3 sm:px-6">
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-[12px] text-muted">Proje<select name="p" defaultValue={pid} className="input mt-1 !w-auto min-w-[220px]">{(projects ?? []).map((x) => <option key={x.id} value={x.id}>{x.job_no} · {x.name}</option>)}</select></label>
          <button className="btn-ghost">Aç</button>
        </form>
        {(schedules ?? []).length > 0 && (
          <nav className="flex flex-wrap gap-1">{(schedules ?? []).map((x) => <Link key={x.id} href={`/app/planning?p=${pid}&s=${x.id}&sekme=${tab}`} className={`rounded-full border px-3 py-1 text-[12px] ${x.id === sch?.id ? 'border-gold bg-gold/15 text-ink' : 'border-border text-muted hover:text-ink'}`}>{x.name}{x.baseline_no ? ` · BL${x.baseline_no}` : ''}</Link>)}</nav>)}
        {canCreate && pid && (
          <form action={createSchedule} className="ms-auto flex items-end gap-2"><H n="project_id" v={pid} />
            <input name="name" required placeholder="Yeni program adı" className="input !w-48" /><button className="btn-ghost">+ Program</button></form>)}
      </div>

      {!pid ? <div className="p-6"><Empty title="Proje yok" text="Önce Ana veri › Projeler'den proje açın." /></div> : (
        <>
          {sch && <Tabs base="/app/planning" cur={tab} keep={{ p: pid, s: sch.id }} tabs={[['program', `Program · ${acts.length}`], ['ilerleme', 'İlerleme · S-eğrisi'], ['aktar', 'İçe aktar']]} />}
          <div className="space-y-4 p-4 sm:p-6">
            {sch && tab !== 'aktar' && (
              <StatGrid cols={4}>
                <Stat label="Gerçekleşen ilerleme" value={`%${fmtNum(actual, 1)}`} icon={TrendingUp} tone="gold" ring={actual} sub={`ağırlıklı · ${acts.length} aktivite`} />
                <Stat label="Planlanan (bugün)" value={`%${fmtNum(planned, 1)}`} icon={CalendarClock} sub={hasBl ? `baz plan ${sch.baseline_no} · fark ${fmtNum(actual - planned, 1)} puan` : 'baz plan yok · güncel tarihler'} tone={actual + 0.05 < planned ? 'warn' : 'ok'} />
                <Stat label="Kritik yolda geciken" value={lateCrit.length} icon={Route} tone={lateCrit.length ? 'danger' : 'ok'} sub={`toplam geciken ${late.length}`} href={href({ sekme: 'program', f: 'late' })} />
                <Stat label="Program bitişi" value={net ? fmtDate(net.finish) : '—'} icon={Gauge} sub={netErr || (net ? `kritik yol ${net.critical.length} aktivite` : 'aktivite yok')} tone={netErr ? 'danger' : undefined} />
              </StatGrid>)}

            {!sch && tab !== 'aktar' && <Section><Empty title="Bu projede iş programı yok" text="Sağ üstten boş bir program açın ya da MS Project / P6 / CSV dosyasını içe aktarın." action={<Link href={href({ sekme: 'aktar' })} className="btn-gold">İçe aktar</Link>} /></Section>}

            {sch && tab === 'program' && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1"><StatusTabs cur={sp.f ?? ''} href={(k) => href({ f: k || undefined })} tabs={F.map(([k, l]) => ({ k, l, n: acts.filter((a) => match(a) && inTab(a, k)).length, tone: k === 'late' || k === 'crit' ? 'danger' : k === 'done' ? 'ok' : k === 'wip' ? 'gold' : undefined }))} /></div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form className="flex flex-1 flex-wrap gap-2"><H n="p" v={pid} /><H n="s" v={sch.id} /><H n="sekme" v="program" />{sp.f && <H n="f" v={sp.f} />}
                    <input name="q" defaultValue={sp.q} placeholder="Kod, ad, sorumlu, WPS ara…" className="input !w-64" /><button className="btn-ghost">Ara</button></form>
                  {canEdit && <form action={computeDates}><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><button className="btn-ghost" title="İleri / geri geçiş: öncülü olan aktiviteler en erken tarihlere çekilir">Kritik yolu hesapla</button></form>}
                </div>
                <FilterChips chips={chips} clear={chips.length > 1 ? href({ f: undefined, q: undefined }) : undefined} />
                {netErr && <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-[13px] text-danger">{netErr}</p>}

                <Section title="Aktiviteler" sub="Satırı değiştirip Kaydet'e basın. Öncül: A10, A20SS+2, A30FF-1 (FS varsayılan, gün)" pad={false}>
                  <div className="overflow-x-auto">
                    <table className="tbl tbl-sticky min-w-full text-[12px]">
                      <thead><tr><th>Kod</th><th className="min-w-[200px]">Ad</th><th>Başlangıç</th><th>Bitiş</th><th className="text-end">Süre</th><th className="text-end">Ağırlık</th><th>Sorumlu</th><th>Öncüller</th><th className="text-end">İlerleme</th><th className="text-end">Bolluk</th>{hasBl && <><th>BL bitiş</th><th className="text-end">Sapma</th></>}<th /></tr></thead>
                      <tbody>
                        {rows.map((a) => {
                          const fid = `r-${a.id}`, n = net?.rows.get(a.id), v = varianceDays(a.finish_date, a.bl_finish), isL = late.includes(a);
                          const ro = !canEdit;
                          return (
                            <tr key={a.id} className={crit(a.id) ? '[&>td:first-child]:border-s-2 [&>td:first-child]:border-s-danger' : ''}>
                              <td className="code whitespace-nowrap">{a.code}{crit(a.id) && <span className="ms-1 text-[10px] text-danger" title="Kritik yol">KY</span>}</td>
                              <td><input form={fid} name="name" defaultValue={a.name} disabled={ro} className="input !py-1 text-[12px]" /></td>
                              <td><DateField form={fid} name="start_date" defaultValue={a.start_date ?? ''} disabled={ro} className="input !w-[120px] !py-1 text-[12px]" /></td>
                              <td><DateField form={fid} name="finish_date" defaultValue={a.finish_date ?? ''} disabled={ro} className="input !w-[120px] !py-1 text-[12px]" /></td>
                              <td><input form={fid} name="duration" defaultValue={a.duration ?? ''} disabled={ro} inputMode="numeric" className="input !w-16 !py-1 text-end text-[12px]" /></td>
                              <td><input form={fid} name="weight" defaultValue={a.weight} disabled={ro} inputMode="decimal" className="input !w-16 !py-1 text-end text-[12px]" /></td>
                              <td><input form={fid} name="responsible" defaultValue={a.responsible ?? ''} disabled={ro} className="input !w-28 !py-1 text-[12px]" /></td>
                              <td><input form={fid} name="preds" defaultValue={predsOf(a.id)} disabled={ro} className="input !w-32 !py-1 font-mono text-[11px]" /></td>
                              <td className="num whitespace-nowrap">{isL ? <Pill tone="danger" dot={false}>%{fmtNum(a.progress, 0)}</Pill> : `%${fmtNum(a.progress, 0)}`}</td>
                              <td className={`num ${n?.critical ? 'text-danger' : 'text-muted'}`}>{n ? n.float : '—'}</td>
                              {hasBl && <><td className="whitespace-nowrap text-muted">{fmtDate(a.bl_finish)}</td><td className={`num ${v && v > 0 ? 'text-danger' : v && v < 0 ? 'text-ok' : 'text-muted'}`}>{v === null ? '—' : v > 0 ? `+${v}` : v}</td></>}
                              <td className="whitespace-nowrap">
                                {canEdit && <form id={fid} action={saveActivity} className="inline"><H n="id" v={a.id} /><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><H n="_finish0" v={a.finish_date} /><H n="_dur0" v={a.duration === null ? '' : String(a.duration)} /><button className="btn-ghost !px-2 !py-1 text-[12px]">Kaydet</button></form>}
                                {canEdit && <form action={deleteActivity} className="ms-1 inline"><H n="id" v={a.id} /><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><button className="text-[11px] text-muted hover:text-danger" title="Aktiviteyi sil">Sil</button></form>}
                              </td>
                            </tr>);
                        })}
                        {canEdit && (
                          <tr id="yeni" className="bg-surface-2/40">
                            <td><input form="r-new" name="code" required placeholder="Kod *" className="input !w-24 !py-1 font-mono text-[12px]" /></td>
                            <td><input form="r-new" name="name" required placeholder="Aktivite adı *" className="input !py-1 text-[12px]" /></td>
                            <td><DateField form="r-new" name="start_date" className="input !w-[120px] !py-1 text-[12px]" /></td>
                            <td><DateField form="r-new" name="finish_date" className="input !w-[120px] !py-1 text-[12px]" /></td>
                            <td><input form="r-new" name="duration" placeholder="gün" inputMode="numeric" className="input !w-16 !py-1 text-end text-[12px]" /></td>
                            <td><input form="r-new" name="weight" placeholder="1" inputMode="decimal" className="input !w-16 !py-1 text-end text-[12px]" /></td>
                            <td><input form="r-new" name="responsible" placeholder="Sorumlu" className="input !w-28 !py-1 text-[12px]" /></td>
                            <td><input form="r-new" name="preds" placeholder="A10FS+2" className="input !w-32 !py-1 font-mono text-[11px]" /></td>
                            <td colSpan={hasBl ? 4 : 2} />
                            <td><form id="r-new" action={saveActivity}><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><button className="btn-gold !px-3 !py-1 text-[12px]">Ekle</button></form></td>
                          </tr>)}
                      </tbody>
                    </table>
                  </div>
                  {!acts.length && <Empty compact title="Aktivite yok" text="Alttaki satırdan ekleyin ya da dosyadan içe aktarın." />}
                  <p className="border-t border-border px-4 py-2 text-[11px] text-muted">{rows.length} / {acts.length} aktivite · KY = kritik yol (bolluk ≤ 0) · Bolluk ve sapma gün · Süre takvim günü (0 = kilometre taşı)</p>
                </Section>

                <Section title="Gantt" sub="Kırmızı: kritik yol · ince gri çizgi: baz plan · altın dikey çizgi: bugün · koyu dolgu: ilerleme" pad={false}>
                  <Gantt today={today} rows={(sp.f || sp.q ? rows : acts).slice(0, 400).map((a) => ({ id: a.id, code: a.code, name: a.name, start: a.start_date, finish: a.finish_date, bl_start: a.bl_start, bl_finish: a.bl_finish, progress: Number(a.progress), critical: crit(a.id), milestone: a.duration === 0, late: late.includes(a) }))} />
                </Section>
                {canDel && <form action={deleteSchedule} className="text-end"><H n="id" v={sch.id} /><H n="project_id" v={pid} /><button className="text-[12px] text-muted hover:text-danger">“{sch.name}” programını sil</button></form>}
              </>)}

            {sch && tab === 'ilerleme' && <Progress supabase={supabase} sch={sch} pid={pid} acts={acts} P={P} today={today} canProg={canProg} actual={actual} planned={planned} />}

            {tab === 'aktar' && (
              <Section title="İçe aktar · CSV, MS Project XML, Primavera P6 XER" sub="Aynı koddaki aktivite güncellenir; yeni kodlar eklenir. Ağırlık verilmezse süre (gün) ağırlık olur.">
                <form action={importSchedule} className="grid gap-3 sm:grid-cols-2">
                  <H n="project_id" v={pid} />
                  <label className="text-[12px] text-muted">Hedef program<select name="schedule_id" defaultValue={sch?.id ?? ''} className="input mt-1"><option value="">Yeni program aç</option>{(schedules ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
                  <label className="text-[12px] text-muted">Yeni program adı (yeni açılıyorsa)<input name="name" placeholder={`${proj?.job_no ?? ''} ana program`} className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">Dosya (.csv, .xml, .xer · en çok 5 MB)<input type="file" name="file" required accept=".csv,.txt,.xml,.xer" className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">Mevcut programa<select name="mode" defaultValue="merge" className="input mt-1"><option value="merge">Birleştir (aynı kod güncellenir)</option><option value="replace">Yerine koy (eski aktiviteler ve ilerlemeleri silinir)</option></select></label>
                  {(canCreate || canEdit) ? <div className="sm:col-span-2"><button className="btn-gold">İçe aktar</button></div> : <p className="text-[12px] text-muted sm:col-span-2">İçe aktarma için iş programı yetkisi gerekir.</p>}
                </form>
                <div className="mt-5 grid gap-4 text-[12px] text-muted lg:grid-cols-3">
                  <div><p className="font-semibold text-ink">CSV</p><p>Başlık satırı: <code>kod;ad;başlangıç;bitiş;süre;ağırlık;sorumlu;ilerleme;öncüller</code>. Tarih gg.aa.yyyy ya da yyyy-aa-gg. Öncüller: <code>A10, A20SS+2</code>.</p>
                    <a download="program-sablon.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent('﻿kod;ad;başlangıç;bitiş;süre;ağırlık;sorumlu;ilerleme;öncüller\nA10;Mobilizasyon;04.01.2027;;5;1;Şantiye şefi;0;\nA20;Kazı;;;10;3;Taşeron A;0;A10\nA30;Temel betonu;;;8;4;Taşeron B;0;A20FS+2\n')}`} className="mt-1 inline-block text-gold underline">Şablonu indir</a></div>
                  <div><p className="font-semibold text-ink">MS Project XML</p><p>Dosya › Farklı Kaydet › XML. Görev (Task: WBS, ad, başlangıç, bitiş, % tamamlanan) ve öncül bağları (PredecessorLink) alınır; özet görevler atlanır.</p></div>
                  <div><p className="font-semibold text-ink">Primavera P6 XER</p><p>Dışa aktar › XER. TASK (kod, ad, tarih, fiziksel %) ve TASKPRED (FS / SS / FF, gecikme) tabloları alınır. SF bağı FS olarak alınır.</p></div>
                </div>
              </Section>)}
          </div>
        </>)}
    </div>
  );
}

/** İlerleme sekmesi: haftalık giriş, S-eğrisi, kazanılmış değer. */
async function Progress({ supabase, sch, pid, acts, P, today, canProg, actual, planned }: { supabase: any; sch: any; pid: string; acts: any[]; P: any[]; today: string; canProg: boolean; actual: number; planned: number }) {
  const ids = acts.map((a) => a.id);
  const [{ data: entries }, { data: bl }, { data: inv }, { data: dc }, rate] = await Promise.all([
    ids.length ? supabase.from('pl_progress').select('activity_id, as_of, pct').in('activity_id', ids).order('as_of').limit(20000) : Promise.resolve({ data: [] }),
    supabase.from('budget_lines').select('original_amount, approved_changes, currency').eq('project_id', pid),
    supabase.from('invoices').select('net_amount, currency, status').eq('project_id', pid).in('status', ['approved', 'paid']),
    supabase.from('fin_direct_costs').select('amount, currency, status').eq('project_id', pid).eq('status', 'approved'),
    rateFn(supabase),
  ]);
  const E = (entries ?? []) as any[];
  const curve = sCurve(P, E, { today });
  const bac = (bl ?? []).reduce((s: number, b: any) => s + (Number(b.original_amount) + Number(b.approved_changes)) * rate(b.currency), 0);
  const ac = (inv ?? []).reduce((s: number, i: any) => s + Number(i.net_amount) * rate(i.currency), 0) + (dc ?? []).reduce((s: number, d: any) => s + Number(d.amount) * rate(d.currency), 0);
  const ev = earnedValue(bac, planned, actual, ac);
  const dates = Array.from(new Set(E.map((e) => e.as_of))).sort().reverse().slice(0, 6);
  const wd = new Date(today + 'T00:00:00Z').getUTCDay();
  const friday = addDays(today, wd === 6 ? -1 : wd === 0 ? -2 : 5 - wd);   // haftanın cuması (hafta sonunda geçen cuma)
  const H = ({ n, v }: { n: string; v?: string | null }) => <input type="hidden" name={n} value={v ?? ''} />;
  const k = (v: number | null, d = 2) => (v === null || !Number.isFinite(v) ? '—' : fmtNum(v, d));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Section title="Program S-eğrisi" sub={`Planlanan (${acts.some((a) => a.bl_finish) ? `baz plan ${sch.baseline_no}` : 'güncel tarihler'}) ve gerçekleşen kümülatif ilerleme, haftalık`}>
          {curve.length ? <SCurve pts={curve} today={today} /> : <Empty compact title="Eğri için tarih yok" text="Aktivitelere başlangıç ve bitiş tarihi verin." />}
        </Section>
        <Section title="Kazanılmış değer" sub="Bütçe: bütçe satırları (orijinal + onaylı değişiklik) · Gerçekleşen maliyet: onaylı / ödenmiş fatura + onaylı doğrudan maliyet (TRY)">
          {bac > 0 ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
              <dt className="text-muted">Bütçe (BAC)</dt><dd className="num">{fmtNum(ev.bac, 0)}</dd>
              <dt className="text-muted">Planlanan değer (PV)</dt><dd className="num">{fmtNum(ev.pv, 0)}</dd>
              <dt className="text-muted">Kazanılmış değer (EV)</dt><dd className="num">{fmtNum(ev.ev, 0)}</dd>
              <dt className="text-muted">Gerçekleşen maliyet (AC)</dt><dd className="num">{fmtNum(ev.ac, 0)}</dd>
              <dt className="text-muted">SPI (EV / PV)</dt><dd className={`num font-semibold ${ev.spi !== null && ev.spi < 0.95 ? 'text-danger' : 'text-ok'}`}>{k(ev.spi)}</dd>
              <dt className="text-muted">CPI (EV / AC)</dt><dd className={`num font-semibold ${ev.cpi !== null && ev.cpi < 0.95 ? 'text-danger' : 'text-ok'}`}>{k(ev.cpi)}</dd>
              <dt className="text-muted">Tamamlanma tahmini (EAC)</dt><dd className="num">{ev.eac === null ? '—' : fmtNum(ev.eac, 0)}</dd>
            </dl>
          ) : <Empty compact icon={AlertTriangle} title="Bütçe görünmüyor" text="Projede bütçe satırı yok ya da fiyat ve tutarları görme yetkiniz yok. Yalnız program (SPI'sız) ilerleme gösterilir." />}
          <p className="mt-3 text-[11px] text-muted">SPI ve CPI 1'in altındaysa iş programın / bütçenin gerisinde. Ağırlıklar program ağırlığıdır; maliyet ağırlıklı değildir.</p>
        </Section>
      </div>

      <Section title="Haftalık ilerleme girişi" sub="Kümülatif yüzde (o güne kadar yapılan). Yalnız değiştirdiğiniz satırlar kaydedilir; ilerleme geriye gidemez." pad={false}>
        {acts.length ? (
          <form action={saveProgress}>
            <H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} />
            <div className="flex flex-wrap items-end gap-2 px-4 py-3"><label className="text-[12px] text-muted">Tarih (hafta sonu)<DateField name="as_of" defaultValue={friday} className="input mt-1 !w-36" /></label>
              {canProg ? <button className="btn-gold">İlerlemeyi kaydet</button> : <span className="text-[12px] text-muted">İlerleme girme yetkiniz yok.</span>}</div>
            <div className="max-h-[60vh] overflow-auto">
              <table className="tbl tbl-sticky min-w-full text-[12px]">
                <thead><tr><th>Kod</th><th>Aktivite</th><th>Plan</th>{dates.slice().reverse().map((d) => <th key={d} className="text-end">{fmtDate(d).slice(0, 5)}</th>)}<th className="text-end">Planlanan</th><th className="text-end">Yeni %</th></tr></thead>
                <tbody>{acts.map((a) => {
                  const pl = P.find((x) => x.id === a.id)!;
                  const pp = plannedProject([{ ...pl, weight: 1 }], today);
                  return (
                    <tr key={a.id}>
                      <td className="code">{a.code}</td><td className="max-w-[280px] truncate">{a.name}</td>
                      <td className="whitespace-nowrap text-muted">{a.start_date ? `${fmtDate(a.start_date).slice(0, 5)} – ${fmtDate(a.finish_date).slice(0, 5)}` : '—'}</td>
                      {dates.slice().reverse().map((d) => { const e = E.find((x) => x.activity_id === a.id && x.as_of === d); return <td key={d} className="num text-muted">{e ? fmtNum(e.pct, 0) : ''}</td>; })}
                      <td className={`num ${Number(a.progress) + 0.5 < pp ? 'text-danger' : 'text-muted'}`}>{fmtNum(pp, 0)}</td>
                      <td className="text-end"><H n={`cur_${a.id}`} v={String(Number(a.progress))} /><input name={`pct_${a.id}`} defaultValue={Number(a.progress)} disabled={!canProg} inputMode="decimal" className="input !w-20 !py-1 text-end text-[12px]" /></td>
                    </tr>);
                })}</tbody>
              </table>
            </div>
          </form>
        ) : <Empty compact title="Aktivite yok" />}
      </Section>
      <p className="text-[12px] text-muted"><Activity size={13} className="me-1 inline" />Planlanan değer aktivite süresine doğrusal yayılır; gerçekleşen, girilen son kümülatif yüzdedir. Fark {fmtNum(actual - planned, 1)} puan · son giriş {dates[0] ? fmtDate(dates[0]) : 'yok'}{dates[0] ? ` (${diffDays(today, dates[0])} gün önce)` : ''}.</p>
    </div>
  );
}
