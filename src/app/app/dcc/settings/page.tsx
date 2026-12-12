import Link from 'next/link';
import { dccPage, pickerOptions, curProject } from '@/lib/dcc-server';
import { loadCfg, LIST_KEYS, ATTR_KEYS } from '@/lib/dcc-config';
import { displayName } from '@/lib/session';
import { DCC_BASE, ORG_KINDS, ORG_ROLES, orgKindLabel, RESPONSE, respLabel, toneCls } from '@/lib/dcc';
import { saveOrg, orgsFromVendors, addMember, removeMember, setProjectOrg, addDistRule, removeDistRule, saveListItem, deleteListItem, saveMailType, saveReviewSet } from '../setup-actions';
import { projects } from '../q';
import { DHead, Tag } from '../kit';
import Picker from '../Picker';

const TABS: [string, string][] = [['orgs', 'Firmalar ve kullanıcılar'], ['project', 'Proje katılımcıları'], ['types', 'Yazışma türleri'], ['lists', 'Alanlar ve listeler'], ['sets', 'İnceleme sonuç setleri'], ['dist', 'Dağıtım kuralları']];
const COLORS = ['ok', 'warn', 'danger', 'gold', 'info', 'muted'];

/** Ayarlar (Aconex Setup › Project Settings / Organization Admin). */
export default async function Settings({ searchParams: sp }: { searchParams: { tab?: string; list?: string; type?: string; set?: string } }) {
  const { supabase: s, org } = await dccPage();
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'orgs';
  const p = curProject();
  const ro = !org.is_home;
  const cfg = await loadCfg(s, p || null);
  return (
    <div>
      <DHead title="Ayarlar" sub={`Proje: ${p ? 'seçili proje' : 'tüm projeler (varsayılanlar)'} · değişiklikleri yalnız ana firma (${org.is_home ? org.name : 'yüklenici'}) yapar`} />
      <nav className="flex gap-1 overflow-x-auto border-b border-border px-4 sm:px-6">{TABS.map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={`whitespace-nowrap border-b-2 px-3 py-2 text-[13px] ${k === tab ? 'border-gold font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}</nav>
      {ro && <p className="mx-4 mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-muted sm:mx-6">Ayarları yalnız ana firma kullanıcıları değiştirebilir.</p>}
      <div className="space-y-4 p-4 sm:p-6">
        {tab === 'orgs' && <Orgs ro={ro} />}
        {tab === 'project' && (p ? <Participants pid={p} ro={ro} /> : <Pick />)}
        {tab === 'dist' && (p ? <Dist pid={p} ro={ro} cfg={cfg} /> : <Pick />)}

        {tab === 'types' && (
          <div className="grid gap-4 xl:grid-cols-[1fr_440px]">
            <div className="card overflow-x-auto"><table className="tbl min-w-[700px]"><thead><tr><th>Kod</th><th>Tür</th><th>Cevap</th><th>Gün</th><th>Ayrıntı alanı</th><th /></tr></thead>
              <tbody>{cfg.allTypes.map((m) => (
                <tr key={m.code} className={m.active ? '' : 'text-muted'}><td className="font-mono font-semibold">{m.code}</td><td>{m.label}{m.transmittal && <Tag tone="info">transmittal</Tag>}<div className="text-[11px] text-muted">{m.en} · {m.description}</div></td><td className="text-[13px]">{respLabel(m.response)}</td><td>{m.days || '—'}</td><td className="text-[12px]">{m.fields.map((f) => f.label).join(', ') || '—'}</td><td><Link href={`?tab=types&type=${m.code}`} className="text-[12px] text-gold">Düzenle</Link></td></tr>
              ))}</tbody></table></div>
            {!ro && (() => {
              const m = cfg.allTypes.find((x) => x.code === sp.type);
              const fields = (m?.fields ?? []).map((f) => [f.key, f.label, f.type === 'list' ? `list:${f.list}` : f.type, f.required ? 'evet' : '', (f.options ?? []).join(', ')].join(' | ')).join('\n');
              return (
                <form action={saveMailType} className="card space-y-2 p-4" key={m?.code ?? 'new'}>
                  <p className="font-semibold">{m ? `${m.code} düzenle` : 'Yeni yazışma türü'}</p>
                  <div className="grid grid-cols-[100px_1fr] gap-2"><input name="code" required defaultValue={m?.code} readOnly={!!m} aria-label="Kod" placeholder="KOD" className="input font-mono" /><input name="label" required defaultValue={m?.label} aria-label="Ad" placeholder="Ad" className="input" /></div>
                  <input name="en" defaultValue={m?.en ?? ''} aria-label="İngilizce adı" placeholder="İngilizce adı" className="input" />
                  <input name="description" defaultValue={m?.description ?? ''} aria-label="Açıklama" placeholder="Ne zaman kullanılır?" className="input" />
                  <div className="grid grid-cols-3 gap-2">
                    <select name="response" defaultValue={m?.response ?? ''} aria-label="Varsayılan cevap" className="input">{RESPONSE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    <input name="days" type="number" min={0} defaultValue={m?.days ?? 0} aria-label="Cevap süresi (gün)" className="input" />
                    <select name="reply_type" defaultValue={m?.reply_type ?? 'RES'} aria-label="Cevap türü" className="input">{cfg.allTypes.map((x) => <option key={x.code} value={x.code}>Cevap: {x.code}</option>)}</select>
                  </div>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="transmittal" defaultChecked={m?.transmittal} />Kayıt defterinden doküman taşır (gönderim nedeni zorunlu)</label>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="inactive" defaultChecked={m ? !m.active : false} />Kullanım dışı</label>
                  <label htmlFor="mt-f" className="label">Ayrıntı alanları (satır satır)</label>
                  <textarea id="mt-f" name="fields" rows={6} defaultValue={fields} className="input font-mono text-[12px]" placeholder={'question | Soru | textarea | evet\nschedule | Programa etkisi? | yesno | evet\ndiscipline | Disiplin | list:discipline'} />
                  <p className="text-[11px] text-muted">Biçim: anahtar | Etiket | tür | zorunlu | seçenekler. Tür: text, textarea, yesno, date, number, select (seçenekler virgülle), list:discipline (listeden).</p>
                  <div className="flex gap-2"><button className="btn-gold">Kaydet</button>{m && <Link href="?tab=types" className="btn-ghost">Yeni tür</Link>}</div>
                </form>
              );
            })()}
          </div>
        )}

        {tab === 'lists' && (
          <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
            <nav className="card h-fit p-2">{[...LIST_KEYS, ['label', 'Alan etiketleri (Özellik 1–4)'] as [string, string]].map(([k, l]) => <Link key={k} href={`?tab=lists&list=${k}`} className={`block rounded-lg px-3 py-1.5 text-[13px] ${(sp.list ?? 'reason_for_issue') === k ? 'bg-surface-2 font-semibold' : 'hover:bg-surface-2'}`}>{l}</Link>)}</nav>
            {(() => {
              const k = sp.list ?? 'reason_for_issue';
              const isLabel = k === 'label';
              const items = isLabel ? [...ATTR_KEYS.mail, ...ATTR_KEYS.doc].map((a) => ({ code: a, label: cfg.attr(a), color: null })) : cfg.list(k);
              return (
                <div className="space-y-3">
                  <div className="card overflow-x-auto"><table className="tbl"><thead><tr><th>Kod</th><th>Ad</th>{k === 'doc_status' && <th>Renk</th>}<th /></tr></thead>
                    <tbody>{items.map((x) => (
                      <tr key={x.code}><td className="font-mono">{isLabel ? (x.code.startsWith('mail') ? `Yazı · ${x.code.slice(-1)}` : `Doküman · ${x.code.slice(-1)}`) : x.code}</td>
                        <td>{!ro ? <ListEdit k={k} code={x.code} label={x.label} color={x.color} project={p} showColor={k === 'doc_status'} /> : x.label}</td>
                        {k === 'doc_status' && <td>{x.color && <span className={`pill ${toneCls(x.color)}`}>{x.color}</span>}</td>}
                        <td />
                      </tr>
                    ))}</tbody></table></div>
                  {!ro && !isLabel && (
                    <form action={saveListItem} className="card flex flex-wrap gap-2 p-3"><input type="hidden" name="list_key" value={k} />{p && <input type="hidden" name="project_id" value={p} />}
                      <input name="code" required placeholder="KOD" aria-label="Kod" className="input h-9 w-28 py-1 font-mono" /><input name="label" required placeholder="Ad" aria-label="Ad" className="input h-9 w-72 py-1" />
                      <input name="sort" type="number" placeholder="Sıra" aria-label="Sıra" className="input h-9 w-20 py-1" />
                      {k === 'doc_status' && <select name="color" aria-label="Renk" className="input h-9 w-28 py-1">{COLORS.map((c) => <option key={c}>{c}</option>)}</select>}
                      <button className="btn-ghost h-9 py-1">Ekle</button></form>
                  )}
                  <p className="text-[12px] text-muted">{p ? 'Seçili projeye özel liste: projede bir kayıt varsa varsayılan liste yerine o kullanılır.' : 'Varsayılan liste (tüm projeler). Projeye özel liste için üstten proje seçin.'} Kullanılan kodu silmek yerine adını değiştirin.</p>
                </div>
              );
            })()}
          </div>
        )}

        {tab === 'sets' && (
          <div className="grid gap-4 xl:grid-cols-[1fr_460px]">
            <div className="space-y-3">{cfg.sets.map((x) => (
              <div key={x.id} className="card p-4">
                <p className="flex items-center gap-2 font-semibold">{x.name}{x.is_default && <Tag tone="ok">Varsayılan</Tag>}<span className="text-[12px] font-normal text-muted">{x.project_id ? 'proje seti' : 'tüm projeler'}</span><Link href={`?tab=sets&set=${x.id}`} className="ms-auto text-[12px] font-normal text-gold">Düzenle</Link></p>
                <ol className="mt-2 space-y-1">{x.labels.map((l, i) => <li key={l.code} className="flex items-center gap-2 text-[13px]"><span className={`pill ${toneCls(l.color)}`}>{l.code}</span>{l.label}{l.doc_status && <span className="text-[11px] text-muted">→ durum: {cfg.lbl('doc_status', l.doc_status)}</span>}{i === x.labels.length - 1 && <Tag tone="danger">red (If Rejected)</Tag>}</li>)}</ol>
                {x.auto_doc_status && <p className="mt-2 text-[12px] text-muted">İş akışına girişte doküman durumu: {cfg.lbl('doc_status', x.entry_doc_status)}; bitişte etiketin durumu.</p>}
              </div>
            ))}</div>
            {!ro && (() => {
              const x = cfg.sets.find((y) => y.id === sp.set);
              return (
                <form action={saveReviewSet} key={x?.id ?? 'new'} className="card space-y-2 p-4">
                  <p className="font-semibold">{x ? `${x.name} düzenle` : 'Yeni sonuç seti'}</p>
                  {x && <input type="hidden" name="id" value={x.id} />}{p && <input type="hidden" name="project_id" value={x?.project_id ?? p} />}
                  <input name="name" required defaultValue={x?.name} aria-label="Set adı" placeholder="Set adı" className="input" />
                  <label htmlFor="rs-l" className="label">Etiketler (en az etkiliden red’e, en çok 6)</label>
                  <textarea id="rs-l" name="labels" rows={6} defaultValue={(x?.labels ?? []).map((l) => [l.code, l.label, l.color, l.doc_status ?? ''].join(' | ')).join('\n')} className="input font-mono text-[12px]" placeholder={'D | Bilgi için alındı | muted | FI\nA | Onaylandı | ok | APP\nB | Notlu onay | gold | APC\nC | Revize et, tekrar sun | danger | REJ'} />
                  <p className="text-[11px] text-muted">Biçim: KOD | Etiket | renk (ok, warn, danger, gold, info, muted) | doküman durumu kodu. En alttaki satır red sayılır; “en düşük sonuç” kuralında en alttaki kazanır.</p>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="auto_doc_status" defaultChecked={x?.auto_doc_status} />Girişte ve bitişte doküman durumunu otomatik güncelle</label>
                  <select name="entry_doc_status" defaultValue={x?.entry_doc_status ?? 'FR'} aria-label="Girişteki durum" className="input">{cfg.list('doc_status').map((d) => <option key={d.code} value={d.code}>Girişte: {d.label}</option>)}</select>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_default" defaultChecked={x?.is_default} />Varsayılan set</label>
                  <div className="flex gap-2"><button className="btn-gold">Kaydet</button>{x && <Link href="?tab=sets" className="btn-ghost">Yeni set</Link>}</div>
                </form>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}

const Pick = () => <p className="card p-6 text-[13px] text-muted">Bu ayar projeye özeldir: üst menüdeki proje seçiciden bir proje seçin.</p>;

function ListEdit({ k, code, label, color, project, showColor }: { k: string; code: string; label: string; color: string | null; project: string; showColor: boolean }) {
  return (
    <form action={saveListItem} className="flex gap-1">
      <input type="hidden" name="list_key" value={k} /><input type="hidden" name="code" value={code} />{project && <input type="hidden" name="project_id" value={project} />}
      <input name="label" defaultValue={label} aria-label={`${code} adı`} className="input h-8 py-1" />
      {showColor && <select name="color" defaultValue={color ?? 'muted'} aria-label="Renk" className="input h-8 w-24 py-1">{COLORS.map((c) => <option key={c}>{c}</option>)}</select>}
      <button className="btn-ghost h-8 px-2 py-1 text-[12px]">Kaydet</button>
    </form>
  );
}

async function Orgs({ ro }: { ro: boolean }) {
  const { supabase: s } = await dccPage();
  const [pj, { data: orgs }, { data: mem }, { data: vendors }, opts] = await Promise.all([
    projects(s), s.from('dc_orgs').select('*').order('is_home', { ascending: false }).order('name'),
    s.from('dc_org_members').select('org_id, user_id, role, profiles(first_name, last_name, email)'),
    s.from('vendors').select('id, name').neq('status', 'candidate').order('name').limit(2000), pickerOptions(s, null),
  ]);
  const users = opts.filter((o) => o.v.startsWith('u:'));
  return (
    <>
      <p className="text-[13px] text-muted">Her firmanın kendi kayıt defteri ve yazı kutusu vardır. Firma kodu numaralarda kullanılır: <b>KOD-TÜR-000001</b>. Üyeliği olmayan kullanıcılar ana firmadadır.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {(orgs ?? []).map((o) => {
          const ms = (mem ?? []).filter((m) => m.org_id === o.id);
          return (
            <div key={o.id} className="card p-4">
              <form action={saveOrg} className="grid grid-cols-[80px_1fr] gap-2">
                <input type="hidden" name="id" value={o.id} />
                <input name="code" defaultValue={o.code} aria-label="Kod" className="input h-9 py-1 font-mono font-semibold" disabled={ro} />
                <input name="name" defaultValue={o.name} aria-label="Ad" className="input h-9 py-1" disabled={ro} />
                <select name="kind" defaultValue={o.kind} aria-label="Tür" className="input col-span-2 h-9 py-1 sm:col-span-1" disabled={ro || o.is_home}>{ORG_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <div className="col-span-2 grid grid-cols-2 gap-2 sm:col-span-1">
                  <select name="vendor_id" defaultValue={o.vendor_id ?? ''} aria-label="Tedarikçi kartı" className="input h-9 py-1" disabled={ro}><option value="">Tedarikçi kartı yok</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
                  <input name="email_domain" defaultValue={o.email_domain ?? ''} placeholder="firma.com" aria-label="E-posta alanı" className="input h-9 py-1" disabled={ro} />
                </div>
                {!ro && <button className="btn-ghost col-span-2 h-8 py-1 text-[12px]">Kaydet</button>}
              </form>
              <p className="kicker mt-3">{orgKindLabel(o.kind)}{o.is_home ? ' · ana firma' : ''} · {ms.length} üye</p>
              <ul className="mt-1 space-y-1">{ms.map((m: any) => (
                <li key={m.user_id} className="flex items-center justify-between text-[13px]"><span>{m.profiles ? displayName(m.profiles) : m.user_id}<span className="ms-2 text-[11px] text-muted">{ORG_ROLES.find(([k]) => k === m.role)?.[1]}</span></span>
                  {!ro && <form action={removeMember}><input type="hidden" name="org_id" value={o.id} /><input type="hidden" name="user_id" value={m.user_id} /><button className="text-[12px] text-muted hover:text-danger">Çıkar</button></form>}</li>))}</ul>
              {!ro && (
                <form action={addMember} className="mt-2 grid grid-cols-[1fr_150px_auto] gap-1.5">
                  <input type="hidden" name="org_id" value={o.id} />
                  <Picker name="user" options={users} single placeholder="Kullanıcı ekle…" />
                  <select name="role" aria-label="Rol" className="input h-10 py-1">{ORG_ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <button className="btn-ghost h-10 py-1 text-[12px]">Ekle</button>
                </form>
              )}
            </div>
          );
        })}
      </div>
      {!ro && (
        <div className="grid gap-3 lg:grid-cols-2">
          <form action={saveOrg} className="card grid grid-cols-[80px_1fr] gap-2 p-4">
            <p className="col-span-2 font-semibold">Yeni firma</p>
            <input name="code" required placeholder="KOD" aria-label="Kod" className="input h-9 py-1" />
            <input name="name" required placeholder="Firma adı" aria-label="Ad" className="input h-9 py-1" />
            <select name="kind" aria-label="Tür" className="input col-span-2 h-9 py-1">{ORG_KINDS.filter(([k]) => k !== 'home').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select name="vendor_id" aria-label="Tedarikçi kartı" className="input col-span-2 h-9 py-1"><option value="">Tedarikçi kartı (isteğe bağlı)</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <button className="btn-gold col-span-2">Firma ekle</button>
          </form>
          <form action={orgsFromVendors} className="card space-y-2 p-4">
            <p className="font-semibold">Siparişlerdeki tedarikçi ve taşeronlardan firma oluştur</p>
            <p className="text-[13px] text-muted">Seçilen projede siparişi olan ve firma kaydı bulunmayan her tedarikçi için kodlu firma açılır.</p>
            <select name="project_id" aria-label="Proje" className="input"><option value="">Tüm projeler</option>{pj.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
            <button className="btn-ghost">Oluştur</button>
          </form>
        </div>
      )}
    </>
  );
}

async function Participants({ pid, ro }: { pid: string; ro: boolean }) {
  const { supabase: s } = await dccPage();
  const [{ data: po }, { data: orgs }] = await Promise.all([s.from('dc_project_orgs').select('org_id, role, dc_orgs(code, name, kind)').eq('project_id', pid), s.from('dc_orgs').select('id, code, name').eq('is_active', true).order('name')]);
  return (
    <div className="card overflow-x-auto">
      <table className="tbl"><thead><tr><th>Firma</th><th>Projedeki rolü</th><th /></tr></thead>
        <tbody>{(po ?? []).map((x: any) => <tr key={x.org_id}><td>{x.dc_orgs?.code} · {x.dc_orgs?.name}</td><td>{x.role ?? orgKindLabel(x.dc_orgs?.kind)}</td><td>{!ro && <form action={setProjectOrg}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="org_id" value={x.org_id} /><input type="hidden" name="remove" value="1" /><button className="text-[12px] text-muted hover:text-danger">Çıkar</button></form>}</td></tr>)}</tbody></table>
      {!po?.length && <p className="p-4 text-[13px] text-muted">Katılımcı tanımlı değil: seçicilerde tüm firmalar görünür.</p>}
      {!ro && <form action={setProjectOrg} className="flex flex-wrap gap-2 border-t border-border p-3"><input type="hidden" name="project_id" value={pid} />
        <select name="org_id" aria-label="Firma" className="input h-9 w-64 py-1">{(orgs ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select>
        <input name="role" placeholder="Rol (örn. Mekanik taşeron)" aria-label="Rol" className="input h-9 w-64 py-1" /><button className="btn-ghost h-9 py-1">Ekle</button></form>}
    </div>
  );
}

async function Dist({ pid, ro, cfg }: { pid: string; ro: boolean; cfg: Awaited<ReturnType<typeof loadCfg>> }) {
  const { supabase: s } = await dccPage();
  const [{ data: rules }, { data: orgs }, opts] = await Promise.all([
    s.from('dc_dist_rules').select('*, profiles(first_name, last_name, email), dc_orgs(code, name)').eq('project_id', pid).order('discipline'),
    s.from('dc_orgs').select('id, code, name').eq('is_active', true).order('name'),
    pickerOptions(s, pid),
  ]);
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted">Transmittal’da “Dağıtımı önizle” ve kayıt defterinden gönderimde, dokümanların disiplin / türüne uyan kurallar alıcıları ekler: <b>İşlem</b> → Kime, <b>Bilgi</b> → Cc.</p>
      <div className="card overflow-x-auto">
        <table className="tbl min-w-[700px]"><thead><tr><th>Disiplin</th><th>Tür</th><th>Firma</th><th>Kişi</th><th>Rol</th><th /></tr></thead>
          <tbody>{(rules ?? []).map((r: any) => <tr key={r.id}><td>{r.discipline ? cfg.lbl('discipline', r.discipline) : 'Tümü'}</td><td>{r.doc_type ? cfg.lbl('doc_type', r.doc_type) : 'Tümü'}</td><td>{r.dc_orgs?.name}</td><td>{r.profiles ? displayName(r.profiles) : 'Doküman kontrolcüleri'}</td><td>{r.action === 'action' ? 'İşlem (Kime)' : 'Bilgi (Cc)'}</td>
            <td>{!ro && <form action={removeDistRule}><input type="hidden" name="id" value={r.id} /><button className="text-[12px] text-muted hover:text-danger">Sil</button></form>}</td></tr>)}</tbody></table>
        {!ro && <form action={addDistRule} className="grid gap-2 border-t border-border p-3 md:grid-cols-[150px_150px_200px_1fr_130px_auto]"><input type="hidden" name="project_id" value={pid} />
          <select name="discipline" aria-label="Disiplin" className="input h-10 py-1"><option value="">Tüm disiplinler</option>{cfg.list('discipline').map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
          <select name="doc_type" aria-label="Tür" className="input h-10 py-1"><option value="">Tüm türler</option>{cfg.list('doc_type').map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
          <select name="org_id" required aria-label="Firma" className="input h-10 py-1">{(orgs ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select>
          <Picker name="user" options={opts.filter((o) => o.v.startsWith('u:'))} single placeholder="Kişi (boş = kontrolcüler)" />
          <select name="action" aria-label="Rol" className="input h-10 py-1"><option value="action">İşlem (Kime)</option><option value="info">Bilgi (Cc)</option></select>
          <button className="btn-ghost h-10 py-1">Ekle</button></form>}
      </div>
    </div>
  );
}
