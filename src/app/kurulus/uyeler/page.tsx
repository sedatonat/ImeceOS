import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, SidePanel, StatusTabs } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { displayName } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { addMember, addOverride, giveProfile, removeOverride, saveMember, takeProfile } from '../actions';
import { tree } from '../tree';

const WHY: Record<string, string> = {
  from_profile: 'profilden', granted_to_person: 'kişiye eklendi', denied_to_person: 'kişiden kaldırıldı',
  module_off: 'modül kapalı', no_rule: 'kural yok', account_inactive: 'hesap pasif', not_member: 'üyelik askıda', invalid_scope: 'kapsam geçersiz',
};

export default async function Members({ searchParams }: { searchParams: { id?: string; durum?: string; q?: string } }) {
  const { supabase, orgId, orgName, can } = await requireOrg();
  const [{ data: members }, { data: units }, { data: profiles }, { data: grants }, { data: projects }] = await Promise.all([
    supabase.from('org_members').select('id, user_id, kind, status, unit_id').eq('org_id', orgId).order('created_at'),
    supabase.from('org_units').select('id, parent_id, kind, name').eq('org_id', orgId),
    supabase.from('access_profiles').select('id, name, is_system').eq('org_id', orgId).order('name'),
    supabase.from('member_profiles').select('id, member_id, profile_id, unit_id, project_id').eq('org_id', orgId),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
  ]);
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, email, first_name, last_name').in('id', ids) : { data: [] };
  const who = (uid: string) => (people ?? []).find((p) => p.id === uid);
  const name = (uid: string) => { const p = who(uid); return p ? displayName(p) : 'Adı görünmüyor'; };
  const tr = tree(units ?? []);
  const roles = (profiles ?? []).map((p) => (p.is_system ? { ...p, name: 'Kuruluş yöneticisi' } : p));
  const unitName = (id: string | null) => tr.find((u) => u.id === id)?.path ?? '—';
  const scopeName = (g: { unit_id: string | null; project_id: string | null }) =>
    g.unit_id ? unitName(g.unit_id) : g.project_id ? (projects ?? []).find((p) => p.id === g.project_id)?.name ?? 'proje' : 'Tüm kuruluş';
  const profName = (id: string) => roles.find((p) => p.id === id)?.name ?? '—';

  const durum = searchParams.durum ?? 'hepsi';
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (members ?? [])
    .filter((m) => durum === 'hepsi' || m.status === durum)
    .filter((m) => !q || `${name(m.user_id)} ${who(m.user_id)?.email ?? ''}`.toLocaleLowerCase('tr-TR').includes(q));
  const count = (s: string) => (members ?? []).filter((m) => m.status === s).length;

  const sel = (members ?? []).find((m) => m.id === searchParams.id);
  let effective: { key: string; name: string; allowed: boolean; reason: string; detail: string | null }[] = [];
  let overrides: any[] = [], perms: { key: string; name_tr: string }[] = [];
  if (sel) {
    const [{ data: p }, { data: o }] = await Promise.all([
      supabase.from('permissions').select('key, name_tr').order('key'),
      supabase.from('member_overrides').select('id, permission, effect, reason, expires_on, unit_id, project_id').eq('member_id', sel.id),
    ]);
    perms = p ?? []; overrides = o ?? [];
    if (can.access) effective = await Promise.all(perms.map(async (x) => {
      const { data } = await supabase.rpc('explain_permission', { p_org: orgId, p_key: x.key, p_user: sel.user_id });
      const r = (data as any[])?.[0];
      return { key: x.key, name: x.name_tr, allowed: !!r?.allowed, reason: r?.reason ?? 'no_rule', detail: r?.detail ?? null };
    }));
  }
  const permName = (k: string) => perms.find((p) => p.key === k)?.name_tr ?? k;
  const scopeSelect = (
    <select name="scope" className="input" aria-label="Kapsam" defaultValue="">
      <option value="">Tüm kuruluş</option>
      <optgroup label="Birim ve altı">{tr.map((u) => <option key={u.id} value={`u:${u.id}`}>{u.path}</option>)}</optgroup>
      <optgroup label="Proje">{(projects ?? []).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.job_no} · {p.name}</option>)}</optgroup>
    </select>
  );
  const unitOptions = [<option key="" value="">— Birimsiz —</option>, ...tr.map((u) => <option key={u.id} value={u.id}>{u.path}</option>)];

  return (
    <div>
      <PageHead title="Üyeler" kicker={orgName} />
      <div className="space-y-4 p-4 sm:p-6">
        {can.usersEdit && (
          <Section title="Üye ekle" sub="Kişi önce kayıt olmuş ve onaylanmış olmalı">
            <form action={addMember} className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
              <Field label="E-posta" required><input name="email" type="email" required className="input" /></Field>
              <Field label="Tür"><select name="kind" className="input"><option value="member">Üye</option><option value="guest">Misafir (yalnız proje)</option></select></Field>
              <Field label="Birim"><select name="unit_id" className="input">{unitOptions}</select></Field>
              <button className="btn-gold">Ekle</button>
            </form>
          </Section>)}
        <StatusTabs cur={durum} href={(k) => `/kurulus/uyeler?durum=${k}`} tabs={[{ k: 'hepsi', l: 'Hepsi', n: members?.length ?? 0 }, { k: 'active', l: 'Aktif', n: count('active'), tone: 'ok' }, { k: 'suspended', l: 'Askıda', n: count('suspended'), tone: 'danger' }]} />
        <form className="flex gap-2">
          <input type="hidden" name="durum" value={durum} />
          <input name="q" defaultValue={searchParams.q} placeholder="Ad ya da e-posta ara" className="input max-w-xs" />
          <button className="btn-ghost">Ara</button>
        </form>
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Kişi</th><th>Tür</th><th>Birim</th><th>Profiller</th><th>Durum</th></tr></thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id}>
                  <td><Link href={`/kurulus/uyeler?id=${m.id}`} scroll={false} className="font-medium text-gold hover:underline">{name(m.user_id)}</Link><span className="block text-[11px] text-muted">{who(m.user_id)?.email}</span></td>
                  <td>{m.kind === 'guest' ? 'Misafir' : 'Üye'}</td>
                  <td>{unitName(m.unit_id)}</td>
                  <td>{(grants ?? []).filter((g) => g.member_id === m.id).map((g) => <span key={g.id} className="chip me-1">{profName(g.profile_id)}</span>)}</td>
                  <td><Pill tone={m.status === 'active' ? 'ok' : 'danger'}>{m.status === 'active' ? 'Aktif' : 'Askıda'}</Pill></td>
                </tr>))}
            </tbody>
          </table>
          {!list.length && <Empty compact title="Üye bulunamadı" />}
        </div>
      </div>

      {sel && (
        <SidePanel wide title={name(sel.user_id)} sub={who(sel.user_id)?.email} close="/kurulus/uyeler">
          <div className="space-y-4">
            <Section title="Üyelik">
              <form action={saveMember} className="grid gap-3 sm:grid-cols-3">
                <input type="hidden" name="id" value={sel.id} />
                <Field label="Durum"><select name="status" defaultValue={sel.status} className="input" disabled={!can.usersEdit}><option value="active">Aktif</option><option value="suspended">Askıda</option></select></Field>
                <Field label="Tür"><select name="kind" defaultValue={sel.kind} className="input" disabled={!can.usersEdit}><option value="member">Üye</option><option value="guest">Misafir</option></select></Field>
                <Field label="Birim"><select name="unit_id" defaultValue={sel.unit_id ?? ''} className="input" disabled={!can.usersEdit}>{unitOptions}</select></Field>
                {can.usersEdit && <button className="btn-gold sm:col-span-3">Kaydet</button>}
              </form>
            </Section>
            <Section title="Yetki profilleri">
              <ul className="mb-3 space-y-1 text-[13px]">
                {(grants ?? []).filter((g) => g.member_id === sel.id).map((g) => (
                  <li key={g.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">{profName(g.profile_id)} <span className="text-muted">· {scopeName(g)}</span></span>
                    {can.accessEdit && <form action={takeProfile}><input type="hidden" name="id" value={g.id} /><button className="text-[12px] text-danger">Kaldır</button></form>}
                  </li>))}
              </ul>
              {can.accessEdit && (
                <form action={giveProfile} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input type="hidden" name="member_id" value={sel.id} />
                  <select name="profile_id" className="input" aria-label="Profil">{roles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                  {scopeSelect}
                  <button className="btn-ghost">Profil ver</button>
                </form>)}
            </Section>
            <Section title="Kişiye özel ekleme / kaldırma" sub="Kaldırma her zaman profilden güçlüdür">
              <ul className="mb-3 space-y-2 text-[13px]">
                {overrides.map((o) => (
                  <li key={o.id} className="flex items-start gap-2">
                    <Pill tone={o.effect === 'grant' ? 'ok' : 'danger'}>{o.effect === 'grant' ? 'Eklendi' : 'Kaldırıldı'}</Pill>
                    <span className="min-w-0 flex-1">{permName(o.permission)}<span className="block text-[11px] text-muted">{scopeName(o)} · {o.reason}{o.expires_on ? ` · ${fmtDate(o.expires_on)} tarihine kadar` : ''}</span></span>
                    {can.accessEdit && <form action={removeOverride}><input type="hidden" name="id" value={o.id} /><button className="text-[12px] text-danger">Sil</button></form>}
                  </li>))}
              </ul>
              {can.accessEdit && (
                <form action={addOverride} className="grid gap-2 sm:grid-cols-2">
                  <input type="hidden" name="member_id" value={sel.id} />
                  <select name="permission" className="input" aria-label="Yetki">{perms.map((p) => <option key={p.key} value={p.key}>{p.name_tr}</option>)}</select>
                  <select name="effect" className="input" aria-label="İşlem"><option value="grant">Ekle</option><option value="deny">Kaldır</option></select>
                  {scopeSelect}
                  <input name="expires_on" type="date" className="input" aria-label="Bitiş tarihi (isteğe bağlı)" />
                  <input name="reason" required placeholder="Gerekçe" className="input sm:col-span-2" />
                  <button className="btn-ghost sm:col-span-2">Kaydet</button>
                </form>)}
            </Section>
            {!!effective.length && (
              <Section title="Şu an neyi yapabilir?" sub="Tüm kuruluş kapsamında" pad={false}>
                <ul className="divide-y divide-border/70">
                  {effective.map((e) => (
                    <li key={e.key} className="flex items-center gap-2 px-4 py-2 text-[13px]">
                      <Pill tone={e.allowed ? 'ok' : 'muted'}>{e.allowed ? 'Evet' : 'Hayır'}</Pill>
                      <span className="min-w-0 flex-1">{e.name}<span className="block font-mono text-[10px] text-muted">{e.key}</span></span>
                      <span className="text-[11px] text-muted">{WHY[e.reason] ?? e.reason}{e.detail ? ` · ${e.detail}` : ''}</span>
                    </li>))}
                </ul>
              </Section>)}
          </div>
        </SidePanel>)}
    </div>
  );
}
