import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill, Ring, SidePanel } from '@/components/ui';
import { CERT, CERT_ORDER, CERT_STATUS, DISC, HANDOVER_UNIT, PARTY, PUNCH_OPEN, QC, SYS_KIND, pct } from '@/lib/qaqc';
import { Empty, F, Flash, Head, NotInstalled, lookups } from '../ui';
import { clientSignCertificate, createSystem, generateUnits, setWetRequired, signCertificate } from '../actions';
import WetUpload from '../WetUpload';

export const dynamic = 'force-dynamic';

/** Teslim (completions): sistem / alt sistem → sertifika. EPC: MC → RFC → RFSU; bina: kısmi teslim → geçici kabul → kesin kabul.
 *  İmza koşulları veritabanında (qc_system_blockers): açık punch, sonuçlanmamış muayene, açık majör/kritik NCR, önceki sertifika. */
export default async function Completions({ searchParams: sp }: { searchParams: { id?: string; p?: string; ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const pid = sp.p ?? L.projects[0]?.id;
  const systems = L.systems.filter((s: any) => s.project_id === pid);
  const [{ data: certs }, { data: pun }, { data: ins }, { data: dept }, { data: party }, { data: ps }] = await Promise.all([
    supabase.from('qc_certificates').select('*').eq('project_id', pid ?? ''),
    supabase.from('qc_punch').select('id, category, status, system_id, location_id').eq('project_id', pid ?? ''),
    supabase.from('qc_inspections').select('id, result, status, system_id, attempt').eq('project_id', pid ?? ''),
    supabase.rpc('qc_is_dept'),
    supabase.rpc('qc_party'),
    supabase.from('qc_project_settings').select('*').eq('project_id', pid ?? '').maybeSingle(),
  ]);
  const clientSide = ['CONSULTANT', 'CLIENT'].includes(party);
  const unit = ps?.handover_unit ?? 'FLOOR';
  const wetOf = (c: any) => c ? (c.wet_sign_required ?? (ps?.wet_sign_kinds ?? []).includes('CERT')) : (ps?.wet_sign_kinds ?? []).includes('CERT');
  const block: Record<string, Record<string, string[]>> = {};
  await Promise.all(systems.flatMap((s: any) => (CERT_ORDER[s.kind] ?? []).map(async (k) => {
    const { data } = await supabase.rpc('qc_system_blockers', { sys: s.id, k });
    (block[s.id] ??= {})[k] = (data as string[] | null) ?? [];
  })));
  const ids = (s: any) => [s.id, ...systems.filter((x: any) => x.parent_id === s.id).map((x: any) => x.id)];
  const stat = (s: any) => {
    const I = (ins ?? []).filter((i: any) => ids(s).includes(i.system_id)), P = (pun ?? []).filter((p: any) => ids(s).includes(p.system_id));
    const ok = I.filter((i: any) => ['A', 'B'].includes(i.result)).length;
    return { insp: I.length, ok, rate: pct(ok, I.filter((i: any) => i.status !== 'DRAFT' && i.status !== 'CANCELLED').length), pA: P.filter((p: any) => p.category === 'A' && PUNCH_OPEN.includes(p.status)).length, pB: P.filter((p: any) => p.category === 'B' && PUNCH_OPEN.includes(p.status)).length, pC: P.filter((p: any) => p.category === 'C' && PUNCH_OPEN.includes(p.status)).length };
  };
  const certOf = (sid: string, k: string) => (certs ?? []).filter((c: any) => c.system_id === sid && c.kind === k && c.status !== 'VOID').sort((a: any, b: any) => (a.status === 'REJECTED' ? 1 : 0) - (b.status === 'REJECTED' ? 1 : 0))[0];
  const cur = systems.find((s: any) => s.id === sp.id);
  const roots = systems.filter((s: any) => !s.parent_id);

  const Card = ({ s, child }: { s: any; child?: boolean }) => { const st = stat(s); return (
    <Link href={`${QC}/completions?p=${pid}&id=${s.id}`} scroll={false} className={`card flex flex-wrap items-center gap-4 p-4 transition hover:border-layer/60 ${child ? 'ms-6' : ''}`}>
      <Ring value={st.rate ?? 0} size={42} tone={(st.rate ?? 0) >= 95 ? 'ok' : 'gold'} />
      <div className="min-w-0 flex-1"><p className="flex items-center gap-2"><span className="code">{s.code}</span><span className="chip">{SYS_KIND[s.kind]}</span></p><p className="truncate font-medium">{s.name}</p>
        <p className="text-[12px] text-muted">{st.ok}/{st.insp} muayene geçti · punch <span className={st.pA ? 'text-danger' : ''}>{st.pA} A</span> · <span className={st.pB ? 'text-warn' : ''}>{st.pB} B</span> · {st.pC} C</p></div>
      <div className="flex flex-wrap gap-1.5">{(CERT_ORDER[s.kind] ?? []).map((k) => { const c = certOf(s.id, k), b = block[s.id]?.[k] ?? []; return (
        <span key={k} title={c?.status === 'SIGNED' ? `İmzalı ${c.signed_on}` : b.length ? b.join(' · ') : 'İmzaya hazır'} className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${c?.status === 'SIGNED' ? 'border-ok/50 bg-ok/10 text-ok' : c?.status === 'SUBMITTED' ? 'border-warn/60 bg-warn/10 text-warn' : b.length ? 'border-border text-muted' : 'border-gold/60 bg-gold/10 text-gold'}`}>{k}{c?.status === 'SIGNED' ? ' ✓' : c?.status === 'SUBMITTED' ? ' ½' : b.length ? '' : ' ●'}</span>); })}</div>
    </Link>); };

  return (
    <div className="min-w-0">
      <Head kicker="teslim · completions" title="Sistemler ve teslim sertifikaları"
        sub="Proje teslim birimlerine bölünür: EPC'de proses sistemi / alt sistemi, binada blok / kat. Her birimin sertifikası ancak koşullar sağlanınca imzalanır: MC için açık A punch, sonuçlanmamış ya da reddedilmiş muayene ve açık majör/kritik NCR olmamalı; RFC / geçici kabul için B punch da kapanmalı; kesin kabul için hiç punch kalmamalı. Altın ● imzaya hazır, ½ yüklenici imzaladı / işveren imzasında, ✓ imzalı. İki imza dijitaldir: önce Kalite (yüklenici), sonra işveren ya da müşavir kendi kullanıcısıyla." />
      <Flash sp={sp} />
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex gap-2"><select name="p" defaultValue={pid} className="input !w-auto">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><button className="btn-ghost">Göster</button></form>
        <form action={generateUnits} className="card flex flex-wrap items-end gap-3 p-4">
          <input type="hidden" name="project_id" value={pid} />
          <div className="min-w-[200px]"><span className="label">Teslim birimi (bu proje)</span><select name="handover_unit" defaultValue={unit} className="input">{Object.entries(HANDOVER_UNIT).map(([k, u]) => <option key={k} value={k}>{u.l}</option>)}</select></div>
          <div className="min-w-[220px]"><span className="label">Sertifika zinciri</span><select name="cert_track" defaultValue={ps?.cert_track ?? 'BUILDING'} className="input"><option value="BUILDING">Kısmi teslim → geçici → kesin kabul</option><option value="PROCESS">MC → RFC → RFSU</option></select></div>
          <button className="btn-ghost" disabled={!dept}>Kaydet ve lokasyonlardan birimleri oluştur</button>
          <p className="w-full text-[11px] text-muted">Seçilen türdeki her lokasyon (ör. her daire) bir teslim birimi olur ve bağlı olduğu bloğun altına girer; alt lokasyonlardaki punch, muayene ve NCR o birimin imzasını engeller. Daire için lokasyon türü “Daire / bağımsız bölüm” olmalı (Lokasyonlar · kat planları). Var olan birimlere dokunulmaz.</p>
        </form>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-2">
            {roots.length ? roots.map((s: any) => <div key={s.id} className="space-y-2"><Card s={s} />{systems.filter((c: any) => c.parent_id === s.id).map((c: any) => <Card key={c.id} s={c} child />)}</div>)
              : <Empty t="Bu projede sistem tanımlı değil" text="Sağdaki formdan blok / kat ya da proses sistemlerini ekleyin." />}
          </div>
          <form action={createSystem} className="card space-y-3 self-start p-4">
            <p className="font-semibold">Sistem / alt sistem ekle</p>
            <input type="hidden" name="project_id" value={pid} />
            <div className="grid grid-cols-2 gap-2">
              <F l="Kod"><input name="code" required className="input" placeholder="10-FG-01" /></F>
              <F l="Tür"><select name="kind" className="input">{Object.entries(SYS_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
            </div>
            <F l="Ad"><input name="name" required className="input" /></F>
            <F l="Üst sistem"><select name="parent_id" className="input"><option value="">— (sistem)</option>{roots.map((s: any) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></F>
            <F l="Disiplin"><select name="discipline" className="input"><option value="">—</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
            <F l="Kapsadığı lokasyonlar"><select name="location_ids" multiple size={6} className="input">{L.locations.filter((l: any) => l.project_id === pid && l.kind !== 'room').map((l: any) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</select></F>
            <button className="btn-gold w-full" disabled={!dept}>Ekle</button>
          </form>
        </div>
      </div>

      {cur && (
        <SidePanel wide title={<><span className="code me-2">{cur.code}</span>{cur.name}</>} sub={`${SYS_KIND[cur.kind]} · durum ${cur.status}`} close={`${QC}/completions?p=${pid}`}>
          <div className="space-y-3">
            {(CERT_ORDER[cur.kind] ?? []).map((k) => { const c = certOf(cur.id, k), b = block[cur.id]?.[k] ?? []; return (
              <div key={k} className={`card p-4 ${c?.status === 'SIGNED' ? 'border-ok/50' : ''}`}>
                <div className="flex flex-wrap items-center gap-2"><p className="flex-1 font-semibold">{CERT[k].l}</p>{c && <span className="code">{c.number}</span>}
                  {c?.status === 'SIGNED' ? <Pill tone="ok">İmzalı · {c.signed_on}</Pill> : c?.status === 'SUBMITTED' ? <Pill tone="warn">İşveren imzasında</Pill> : b.length ? <Pill tone="danger">Engelli</Pill> : <Pill tone="gold">İmzaya hazır</Pill>}</div>
                <p className="mt-1 text-[12px] text-muted">{CERT[k].desc}</p>
                {c && <p className="mt-1 text-[12px]"><span className={c.status === 'REJECTED' ? 'text-danger' : 'text-muted'}>{CERT_STATUS[c.status]?.l}</span>{c.contractor_signed_at ? ` · yüklenici ${L.who[c.contractor_user] ?? ''} ${String(c.contractor_signed_at).slice(0, 10)}` : ''}{c.client_signed_at ? ` · ${PARTY[c.client_party] ?? 'işveren'} ${L.who[c.client_user] ?? ''} ${String(c.client_signed_at).slice(0, 10)}` : ''}</p>}
                {c && c.status !== 'VOID' && (wetOf(c) || c.wet_attachment_id) && (
                  <div className="mt-2 rounded-lg border border-border/70 p-3 text-[12px]">
                    <p className="font-medium">Islak imzalı tutanak {wetOf(c) ? <span className="text-warn">· zorunlu</span> : <span className="text-muted">· isteğe bağlı</span>}</p>
                    {c.wet_attachment_id ? <p className="mt-1"><a href={`/api/dosya/${c.wet_attachment_id}`} target="_blank" className="text-gold">Taranmış tutanak</a> <span className="text-muted">· {L.who[c.wet_signed_by] ?? ''} · {String(c.wet_signed_at ?? '').slice(0, 10)}</span></p>
                      : <p className="mt-1 text-muted">Tutanak taraflarca kâğıt üzerinde imzalanıp taranarak yüklenir; yüklenmeden kabul imzası atılamaz.</p>}
                    {c.status === 'SUBMITTED' && (dept || clientSide) && <div className="mt-2"><WetUpload kind="CERT" id={c.id} label={c.wet_attachment_id ? 'Yeni tarama yükle' : 'Tutanağı yükle'} /></div>}
                  </div>)}
                {c && dept && c.status !== 'SIGNED' && (
                  <form action={setWetRequired} className="mt-2 flex flex-wrap items-center gap-2 text-[12px]"><input type="hidden" name="kind" value="CERT" /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value={`${QC}/completions?p=${pid}&id=${cur.id}`} />
                    <span className="text-muted">Islak imza:</span>
                    <select name="value" defaultValue={c.wet_sign_required === null ? '' : c.wet_sign_required ? '1' : '0'} className="input !w-auto !py-1 text-[12px]"><option value="">Proje ayarı</option><option value="1">Zorunlu</option><option value="0">Zorunlu değil</option></select>
                    <button className="text-gold">Uygula</button></form>)}
                {c?.status === 'SUBMITTED' ? (clientSide ? (
                  <form action={clientSignCertificate.bind(null, c.id)} className="mt-3 flex flex-wrap items-end gap-2"><input type="hidden" name="back" value={`${QC}/completions?p=${pid}&id=${cur.id}`} />
                    <label className="block min-w-[220px] flex-1"><span className="label">Ret gerekçesi</span><input name="note" className="input" /></label>
                    <button name="decision" value="sign" className="btn-gold" disabled={b.length > 0 || (wetOf(c) && !c.wet_signed_at)} title={wetOf(c) && !c.wet_signed_at ? 'Önce ıslak imzalı tutanağı yükleyin' : undefined}>Kabul · imzala</button><button name="decision" value="reject" className="btn-danger">Reddet</button>
                  </form>) : <p className="mt-2 text-[12px] text-warn">İşveren / müşavir imzası bekleniyor (bildirim gönderildi).</p>)
                : c?.status !== 'SIGNED' && (b.length ? <ul className="mt-2 space-y-1 text-[13px] text-danger">{b.map((x) => <li key={x}>• {x}</li>)}</ul> : (
                  <form action={signCertificate} className="mt-3 grid gap-2 sm:grid-cols-2"><input type="hidden" name="system_id" value={cur.id} /><input type="hidden" name="kind" value={k} />
                    <F l="İstisnalar / devreden punch" className="sm:col-span-2"><textarea name="exceptions" defaultValue={c?.exceptions ?? ''} rows={2} className="input" placeholder="C punch listesi ekte…" /></F>
                    <div className="flex gap-2 sm:col-span-2"><button name="go" value="draft" className="btn-ghost">Taslak</button><button name="go" value="sign" className="btn-gold" disabled={!dept}>Yüklenici olarak imzala · işverene gönder</button></div>
                  </form>))}
                {c?.status === 'SIGNED' && c.exceptions && <p className="mt-2 text-[12px]">İstisnalar: {c.exceptions}</p>}
              </div>); })}
            <div className="flex flex-wrap gap-2 text-[12px]">
              <Link href={`${QC}/punch?s=open`} className="btn-ghost">Açık punch</Link>
              <Link href={`${QC}/inspections?tab=open`} className="btn-ghost">Bekleyen muayeneler</Link>
              <Link href="/app/saha/ncr" className="btn-ghost">NCR</Link>
            </div>
          </div>
        </SidePanel>)}
    </div>
  );
}
