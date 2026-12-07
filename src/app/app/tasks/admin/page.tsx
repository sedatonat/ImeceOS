import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { PRIORITY, RESOLUTION } from '@/lib/tasks';
import { loadCatalog } from '@/lib/tasks-server';
import Automation from '../automation';
import { addLevel, removeLevel, saveHierarchy, saveWorkType } from '../actions';
import WorkflowsPanel from '../workflows-panel';
import { Flash, NotInstalled } from '../ui';

export const dynamic = 'force-dynamic';

const TABS: [string, string, string][] = [
  ['types', 'İş tipleri', 'İş tipleri'], ['hierarchy', 'İş tipi hiyerarşisi', 'İş tipleri'],
  ['workflows', 'İş akışları', 'İş akışları'],
  ['statuses', 'Statüler', 'İş kalemi özellikleri'], ['priorities', 'Öncelikler', 'İş kalemi özellikleri'], ['resolutions', 'Çözümler', 'İş kalemi özellikleri'],
  ['automation', 'Otomasyon (tüm alanlar)', 'Otomasyon'],
];
const CAT_TR: Record<string, string> = { TODO: 'Yapılacak', IN_PROGRESS: 'Devam ediyor', DONE: 'Bitti' };

/** Görev yönetimi yönetici ayarları (Jira: Settings › Jira admin settings › Work items). Değişiklik tüm alanlara uygulanır. */
export default async function TaskAdmin({ searchParams }: { searchParams: { tab?: string; w?: string; t?: string; id?: string; ok?: string; err?: string } }) {
  const { supabase, profile } = await requireActive();
  if (profile.role !== 'admin') return <div className="p-10"><p className="kicker">Yetki</p><h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold">Bu ayarlar yalnız site yöneticisine açık</h1><p className="mt-2 text-sm text-muted">İş tipleri, statüler ve iş akışları tüm alanları etkiler.</p></div>;
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const tab = TABS.some((t) => t[0] === searchParams.tab) ? searchParams.tab! : 'types';
  const wfOf = (s: string) => cat.workflows.filter((w) => w.statuses.includes(s));
  const groups = Array.from(new Set(TABS.map((t) => t[2])));
  const { data: lvRows } = await supabase.from('tm_levels').select('level, name').order('level', { ascending: false });
  const levels = ((lvRows ?? []) as { level: number; name: string }[]).length ? (lvRows as { level: number; name: string }[])
    : Array.from(new Set(cat.types.map((t) => t.level))).sort((a, b) => b - a).map((l) => ({ level: l, name: l >= 2 ? 'Girişim' : l === 1 ? 'Epic' : l === 0 ? 'Standart iş' : 'Alt görev' }));
  const lname = (l: number) => levels.find((x) => x.level === l)?.name ?? `Seviye ${l}`;
  const top = levels[0]?.level ?? 1;

  return (
    <div className="flex min-h-[calc(100vh-49px)] min-w-0">
      <nav className="w-60 shrink-0 border-e border-border bg-side/40 p-3 text-[13px]">
        <Link href="/app/tasks" className="flex items-center gap-2 font-semibold hover:text-gold"><ArrowLeft size={14} />Görev yönetimi ayarları</Link>
        {groups.map((g) => (
          <div key={g} className="mt-3">
            <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">{g}</p>
            {TABS.filter((t) => t[2] === g).map(([k, l]) => <Link key={k} href={`/app/tasks/admin?tab=${k}`} className={`mb-0.5 block rounded-md px-2 py-1.5 ${tab === k ? 'bg-gold text-on-gold' : 'hover:bg-surface'}`}>{l}</Link>)}
          </div>))}
      </nav>
      <div className="min-w-0 flex-1 px-6 py-5">
        <h1 className="tracking-[-0.01em] text-[22px] font-semibold">{TABS.find((t) => t[0] === tab)?.[1]}</h1>
        <Flash sp={searchParams} />
        <div className="mt-4">
          {tab === 'types' && (
            <div className="max-w-5xl space-y-5">
              <table className="tbl"><thead><tr><th>Kod</th><th>Ad · seviye · iş akışı</th></tr></thead>
                <tbody>{cat.types.map((t) => (
                  <tr key={t.code}><td className="font-mono text-[12px]">{t.code}</td>
                    <td><form action={saveWorkType} className="grid grid-cols-[1fr_180px_200px_auto] items-center gap-2">
                      <input type="hidden" name="code" value={t.code} />
                      <input name="name" defaultValue={t.name} className="input !py-1 text-[13px]" />
                      <Link href="/app/tasks/admin?tab=hierarchy" className="text-[13px] text-muted hover:text-gold">{t.level} · {lname(t.level)}</Link>
                      <select name="workflow_code" defaultValue={t.workflow_code} className="input !py-1 text-[13px]">{cat.workflows.map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</select>
                      <button className="text-[12px] text-gold">kaydet</button></form></td></tr>))}</tbody></table>
              <form action={saveWorkType} className="card grid gap-3 p-4 sm:grid-cols-[110px_1fr_180px_200px_auto] sm:items-end">
                <input type="hidden" name="new" value="1" />
                <label className="block"><span className="label">Kod *</span><input name="code" required maxLength={6} placeholder="RFI" className="input font-mono uppercase" /></label>
                <label className="block"><span className="label">Ad *</span><input name="name" required placeholder="Bilgi talebi" className="input" /></label>
                <label className="block"><span className="label">Seviye</span><select name="level" defaultValue={0} className="input">{levels.map((l) => <option key={l.level} value={l.level}>{l.level} · {l.name}</option>)}</select></label>
                <label className="block"><span className="label">İş akışı</span><select name="workflow_code" className="input">{cat.workflows.map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</select></label>
                <button className="btn-gold">İş tipi ekle</button>
              </form>
            </div>)}
          {tab === 'hierarchy' && (
            <div className="max-w-4xl">
              <p className="text-[13px] text-muted">Seviye adlarını değiştirin ve iş tiplerini seviyelere atayın. Bir iş yalnız bir üst seviyedeki işin altına bağlanabilir; veritabanı da bu kuralı uygular. Değişiklik tüm alanlara uygulanır.</p>
              <form action={saveHierarchy} className="mt-4">
                <table className="tbl"><thead><tr><th className="w-10">#</th><th className="w-64">Seviye adı</th><th>Bu seviyedeki iş tipleri</th><th className="w-24" /></tr></thead>
                  <tbody>{levels.map((l) => (
                    <tr key={l.level}><td className="text-muted">{l.level}</td>
                      <td><input name={`name_${l.level}`} defaultValue={l.name} className="input !py-1 text-[13px]" /></td>
                      <td>{cat.types.filter((t) => t.level === l.level).length ? <div className="flex flex-wrap gap-2">{cat.types.filter((t) => t.level === l.level).map((t) => (
                        <label key={t.code} className="flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[12px]"><span className="font-mono">{t.code}</span> {t.name}
                          <select name={`lvl_${t.code}`} defaultValue={t.level} disabled={t.code === 'SUB'} title="Seviyeyi değiştir" className="ms-1 rounded border border-border bg-canvas px-1 text-[11px]">{levels.map((x) => <option key={x.level} value={x.level}>{x.level}</option>)}</select></label>))}</div>
                        : <span className="text-[12px] text-muted">İş tipi yok{l.level > 1 ? ' — bir tipi bu seviyeye taşıyın' : ''}</span>}</td>
                      <td className="text-end">{l.level > 1 && l.level === top && !cat.types.some((t) => t.level === l.level) && <button formAction={removeLevel} name="level" value={l.level} className="text-[12px] text-muted underline">kaldır</button>}</td></tr>))}</tbody></table>
                <div className="mt-4 flex flex-wrap items-center gap-3"><button className="btn-gold">Değişiklikleri kaydet</button><span className="text-[12px] text-muted">Seviyesi değişen tipte üst ya da alt işe bağlı kayıt varsa o değişiklik reddedilir.</span></div>
              </form>
              <form action={addLevel} className="mt-6 flex flex-wrap items-end gap-2 border-t border-border pt-4">
                <label className="block"><span className="label">Yeni üst seviye ({top + 1})</span><input name="name" placeholder="Program" className="input w-64" /></label>
                <button className="btn-ghost">+ Seviye oluştur</button>
              </form>
            </div>)}
          {tab === 'statuses' && (
            <table className="tbl max-w-5xl"><thead><tr><th>Ad</th><th>Kategori</th><th>İş akışları</th></tr></thead>
              <tbody>{cat.statuses.map((s) => <tr key={s.code}><td className="font-medium">{s.name}<span className="ms-2 font-mono text-[11px] text-muted">{s.code}</span></td>
                <td><span className={`pill ${s.category === 'DONE' ? 'border-ok/60 text-ok' : s.category === 'IN_PROGRESS' ? 'border-accent/60 text-accent' : 'border-border text-muted'}`}>{CAT_TR[s.category]}</span></td>
                <td className="text-[13px]">{wfOf(s.code).map((w) => <Link key={w.code} href={`/app/tasks/admin?tab=workflows&w=${w.code}`} className="me-2 text-gold">{w.name}</Link>)}{!wfOf(s.code).length && <span className="text-muted">kullanılmıyor</span>}</td></tr>)}</tbody></table>)}
          {tab === 'priorities' && (
            <table className="tbl max-w-3xl"><thead><tr><th>Öncelik</th><th>Kod</th></tr></thead>
              <tbody>{PRIORITY.map(([k, l, tone]) => <tr key={k}><td className={tone}>{k === 'highest' ? '▲▲' : k === 'high' ? '▲' : k === 'low' ? '▼' : '='} {l}</td><td className="font-mono text-[12px]">{k}</td></tr>)}</tbody></table>)}
          {tab === 'resolutions' && (
            <table className="tbl max-w-3xl"><thead><tr><th>Çözüm</th><th>Kod</th></tr></thead>
              <tbody>{Object.entries(RESOLUTION).map(([k, l]) => <tr key={k}><td>{l}</td><td className="font-mono text-[12px]">{k}</td></tr>)}</tbody></table>)}
          {tab === 'workflows' && <WorkflowsPanel searchParams={searchParams} base="/app/tasks/admin?tab=workflows" />}
          {tab === 'automation' && <Automation searchParams={searchParams} base="/app/tasks/admin?tab=automation" />}
        </div>
      </div>
    </div>
  );
}
