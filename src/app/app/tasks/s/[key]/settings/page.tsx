import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireActive } from '@/lib/session';
import type { Space } from '@/lib/tasks';
import { SPACE_CAT, SPACE_ROLES, deptLabel } from '@/lib/tasks';
import { isLeadRole, loadCatalog, loadPeople, spaceRole } from '@/lib/tasks-server';
import { setMember, updateSpace } from '../../../actions';
import Automation from '../../../automation';
import { Field, Flash, NotInstalled } from '../../../ui';

export const dynamic = 'force-dynamic';

const TABS: [string, string][] = [['details', 'Ayrıntılar'], ['people', 'Kişiler'], ['automation', 'Otomasyon'], ['workflows', 'İş akışları'], ['types', 'İş tipleri']];

/** Alan ayarları (Jira: Space settings). Kendi sol menüsü vardır; değişikliği alan lideri / yöneticisi yapar. */
export default async function SpaceSettings({ params, searchParams }: { params: { key: string }; searchParams: { tab?: string; ok?: string; err?: string; id?: string } }) {
  const { supabase, user, profile } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const { data: space } = await supabase.from('tm_spaces').select('*').eq('key', decodeURIComponent(params.key).toUpperCase()).maybeSingle();
  if (!space) notFound();
  const sp = space as Space;
  const tab = TABS.some((t) => t[0] === searchParams.tab) ? searchParams.tab! : 'details';
  const [{ data: mem }, { P, people }, role, { data: teams }, { data: used }] = await Promise.all([
    supabase.from('tm_space_members').select('user_id, role').eq('space_id', sp.id),
    loadPeople(supabase),
    spaceRole(supabase, sp, user.id, profile.role),
    supabase.from('teams').select('code, name').order('code'),
    supabase.from('tm_items').select('type_code').eq('space_id', sp.id).limit(20000),
  ]);
  const can = isLeadRole(role);
  const here = `/app/tasks/s/${sp.key}/settings?tab=${tab}`;
  const usedTypes = new Set((used ?? []).map((x: any) => x.type_code));
  const types = cat.types.filter((t) => t.level >= -1);
  const wfs = Array.from(new Set(types.map((t) => t.workflow_code)));

  return (
    <div className="flex min-h-[calc(100vh-49px)] min-w-0">
      <nav className="w-56 shrink-0 border-r border-border bg-side/40 p-3 text-[13px]">
        <Link href={`/app/tasks/s/${sp.key}`} className="flex items-center gap-2 font-semibold hover:text-gold"><ArrowLeft size={14} />Alan ayarları</Link>
        <p className="mb-3 mt-2 truncate px-1 text-[12px] text-muted">{sp.name} · {sp.key}</p>
        {TABS.map(([k, l]) => <Link key={k} href={`/app/tasks/s/${sp.key}/settings?tab=${k}`} className={`mb-0.5 block rounded-md px-2 py-1.5 ${tab === k ? 'bg-gold text-on-gold' : 'hover:bg-surface'}`}>{l}</Link>)}
        <Link href={`/app/tasks/s/${sp.key}/board/settings`} className="mt-3 block border-t border-border px-2 pt-3 text-muted hover:text-ink">Pano ayarları →</Link>
      </nav>
      <div className="min-w-0 flex-1 px-6 py-5">
        <p className="text-[12px] text-muted"><Link href="/app/tasks/spaces" className="hover:text-ink">Alanlar</Link> / <Link href={`/app/tasks/s/${sp.key}`} className="hover:text-ink">{sp.name}</Link> / Alan ayarları</p>
        <h1 className="mt-1 text-[22px] font-semibold">{TABS.find((t) => t[0] === tab)?.[1]}</h1>
        {!can && <p className="mt-2 text-[13px] text-muted">Salt okunur: değişiklik için alan lideri ya da yöneticisi gerekir.</p>}
        <Flash sp={searchParams} />

        {tab === 'details' && (
          <form action={updateSpace} className="mt-4 max-w-lg space-y-3">
            <input type="hidden" name="key" value={sp.key} /><input type="hidden" name="back" value={here} />
            <Field l="Ad *"><input name="name" defaultValue={sp.name} className="input" disabled={!can} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field l="Alan anahtarı"><input value={sp.key} disabled className="input font-mono" /></Field>
              <Field l="Kategori"><input value={SPACE_CAT.find((c) => c[0] === sp.category)?.[1] ?? sp.category} disabled className="input" /></Field>
            </div>
            <p className="-mt-1 text-[12px] text-muted">Anahtar iş numaralarının ön ekidir ({sp.key}-142) ve değişmez. Departman: {deptLabel(sp.department)}.</p>
            <Field l="Açıklama"><textarea name="description" defaultValue={sp.description ?? ''} rows={3} className="input" disabled={!can} /></Field>
            <Field l="Alan lideri (onaylarda ilk adım)"><select name="lead_id" defaultValue={sp.lead_id ?? ''} className="input" disabled={!can}><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field l="Ekip"><select name="team_code" defaultValue={sp.team_code ?? ''} className="input" disabled={!can}><option value="">—</option>{(teams ?? []).map((t: any) => <option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}</select></Field>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="cycles" defaultChecked={sp.cycles} disabled={!can} /> Dönem (haftalık plan / sprint) kullan</label>
            {can && <button className="btn-gold">Kaydet</button>}
          </form>)}

        {tab === 'people' && (
          <div className="mt-4 max-w-4xl">
            {can && (
              <form action={setMember} className="mb-4 grid gap-2 sm:grid-cols-[1fr_180px_auto]">
                <input type="hidden" name="key" value={sp.key} /><input type="hidden" name="back" value={here} />
                <select name="user_id" className="input"><option value="">Kişi ekle…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <select name="role" className="input">{SPACE_ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <button className="btn-gold">Ekle</button>
              </form>)}
            <table className="tbl"><thead><tr><th>Ad</th><th>Rol</th><th>Ne yapabilir</th><th /></tr></thead>
              <tbody>{(mem ?? []).map((m: any) => (
                <tr key={m.user_id}><td>{P[m.user_id] ?? m.user_id}{sp.lead_id === m.user_id && <span className="ml-2 rounded border border-gold/60 px-1 text-[10px] text-gold">lider</span>}</td>
                  <td>{can ? <form action={setMember} className="flex gap-1"><input type="hidden" name="key" value={sp.key} /><input type="hidden" name="back" value={here} /><input type="hidden" name="user_id" value={m.user_id} />
                    <select name="role" defaultValue={m.role} className="input !py-1 text-[13px]">{SPACE_ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="text-[12px] text-gold">kaydet</button></form>
                    : SPACE_ROLES.find((r) => r[0] === m.role)?.[1] ?? m.role}</td>
                  <td className="text-[12px] text-muted">{SPACE_ROLES.find((r) => r[0] === m.role)?.[2]}</td>
                  <td className="text-right">{can && <form action={setMember}><input type="hidden" name="key" value={sp.key} /><input type="hidden" name="back" value={here} /><input type="hidden" name="user_id" value={m.user_id} /><input type="hidden" name="role" value="remove" /><button className="text-[12px] text-muted underline">çıkar</button></form>}</td></tr>))}</tbody></table>
            <p className="mt-3 text-[12px] text-muted">Üye olmayan iç kullanıcılar alanı görür ve iş açabilir. Gizli işaretli işleri yalnız üyeler görür. Dış taraflar yalnız kendilerine bağlı işleri görür.</p>
          </div>)}

        {tab === 'automation' && <div className="mt-4"><Automation searchParams={searchParams} spaceId={sp.id} base={`/app/tasks/s/${sp.key}/settings?tab=automation`} /></div>}

        {tab === 'workflows' && (
          <div className="mt-4 max-w-4xl">
            <p className="text-[13px] text-muted">Bu alanın iş akışı şeması: hangi iş tipi hangi iş akışını kullanır. İş akışını yalnız site yöneticisi düzenler.</p>
            <table className="tbl mt-3"><thead><tr><th>İş akışı</th><th>İş tipleri</th><th /></tr></thead>
              <tbody>{wfs.map((w) => (
                <tr key={w}><td className="font-medium">{cat.W[w]?.name ?? w}<span className="block text-[11px] text-muted">{cat.W[w]?.statuses.map((s) => cat.S[s]?.name ?? s).join(' → ')}</span></td>
                  <td className="text-[13px]">{types.filter((t) => t.workflow_code === w).map((t) => <span key={t.code} className="mr-2 inline-block">{t.code} · {t.name}</span>)}</td>
                  <td className="text-right"><Link href={`/app/tasks/admin?tab=workflows&w=${w}`} className="text-[12px] text-gold">görüntüle</Link></td></tr>))}</tbody></table>
          </div>)}

        {tab === 'types' && (
          <div className="mt-4 max-w-4xl">
            <p className="text-[13px] text-muted">Bu alanda kullanılabilen iş tipleri; her birinin iş akışı. Hiyerarşi: seviye 1 epic, 0 standart iş, −1 alt görev.</p>
            <table className="tbl mt-3"><thead><tr><th>İş tipi</th><th>Seviye</th><th>İş akışı</th><th className="text-right">Bu alanda</th></tr></thead>
              <tbody>{types.map((t) => (
                <tr key={t.code}><td><span className="font-mono text-[12px]">{t.code}</span> {t.name}</td><td>{t.level}</td><td>{cat.W[t.workflow_code]?.name ?? t.workflow_code}</td>
                  <td className="text-right text-[12px]">{usedTypes.has(t.code) ? (used ?? []).filter((x: any) => x.type_code === t.code).length : '—'}</td></tr>))}</tbody></table>
          </div>)}
      </div>
    </div>
  );
}
