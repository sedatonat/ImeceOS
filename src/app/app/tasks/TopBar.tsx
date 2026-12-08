'use client';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Plus, Search, Settings, X } from 'lucide-react';
import { createItem } from './actions';

type Opt = { v: string; l: string };

/**
 * Jira üst çubuğu: arama, + Oluştur (her yerden açılan pencere), dişli (kişisel ayarlar + yönetim).
 * Yönetim konuları sol menüde değil burada (Jira: Settings › Personal / Jira admin settings).
 */
export default function TopBar({ spaces, types, people, admin, me }: { spaces: Opt[]; types: Opt[]; people: Opt[]; admin: boolean; me: string }) {
  const path = usePathname() ?? '';
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [gear, setGear] = useState(false);
  const gearRef = useRef<HTMLDivElement>(null);
  // Bulunulan alan, Create penceresinde varsayılan alan olur (Jira'daki gibi).
  const curSpace = path.match(/^\/app\/tasks\/s\/([^/]+)/)?.[1]?.toUpperCase();
  const defSpace = spaces.find((s) => s.l.startsWith(curSpace ?? '§'))?.v ?? spaces[0]?.v ?? '';
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); setOpen(true); }
      if (e.key === 'Escape') { setOpen(false); setGear(false); }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, []);
  useEffect(() => {
    if (!gear) return;
    const c = (e: PointerEvent) => { if (gearRef.current && !gearRef.current.contains(e.target as Node)) setGear(false); };
    document.addEventListener('pointerdown', c);
    return () => document.removeEventListener('pointerdown', c);
  }, [gear]);
  useEffect(() => { setGear(false); }, [path]);

  const go = (e: React.FormEvent) => { e.preventDefault(); const s = q.trim(); router.push(s ? `/app/tasks/search?text=${encodeURIComponent(s)}` : '/app/tasks/search'); };

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-canvas/95 px-4 py-2 backdrop-blur sm:px-6">
        <form onSubmit={go} className="flex min-w-0 max-w-xl flex-1 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-muted focus-within:border-gold/70">
          <Search size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara (anahtar, özet, açıklama)" className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-muted/70" />
        </form>
        <button onClick={() => setOpen(true)} title="Oluştur (C)" className="btn-gold flex items-center gap-1 !px-3 !py-1.5 text-[13px]"><Plus size={14} />Oluştur</button>
        <span className="flex-1" />
        <div ref={gearRef} className="relative">
          <button onClick={() => setGear(!gear)} title="Ayarlar" aria-expanded={gear} className={`flex h-8 w-8 items-center justify-center rounded-md border border-border ${gear || path.startsWith('/app/tasks/admin') || path.startsWith('/app/tasks/personal') ? 'text-gold' : 'text-muted hover:text-ink'}`}><Settings size={15} /></button>
          {gear && (
            <div className="absolute end-0 top-full z-40 mt-1 w-80 rounded-xl border border-border bg-surface p-1.5 text-[13px] shadow-2xl">
              <p className="px-2 pb-1 pt-1 text-[10px] uppercase tracking-[0.16em] text-muted">Kişisel ayarlar</p>
              <Link href="/app/tasks/personal" className="block rounded-lg px-2 py-1.5 hover:bg-surface-2"><span className="font-medium">Vekâlet ve bildirimler</span><span className="block text-[11px] text-muted">İzindeyken onaylarınızı kime devredeceğiniz</span></Link>
              {admin && <>
                <p className="mt-1 border-t border-border px-2 pb-1 pt-2 text-[10px] uppercase tracking-[0.16em] text-muted">Görev yönetimi ayarları (yönetici)</p>
                {[
                  ['types', 'İş tipleri', 'Tipler, hiyerarşi, hangi iş akışını kullandığı'],
                  ['statuses', 'Statüler', 'Statü kataloğu ve kategorileri'],
                  ['workflows', 'İş akışları', 'Statüler, geçişler ve geçiş kuralları'],
                  ['priorities', 'Öncelik ve çözüm', 'Öncelikler ve çözüm türleri'],
                  ['automation', 'Otomasyon', 'Tüm alanlardaki tekrar eden görev kuralları'],
                ].map(([k, l, d]) => <Link key={k} href={`/app/tasks/admin?tab=${k}`} className="block rounded-lg px-2 py-1.5 hover:bg-surface-2"><span className="font-medium">{l}</span><span className="block text-[11px] text-muted">{d}</span></Link>)}
              </>}
            </div>)}
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:pt-12" onClick={() => setOpen(false)}>
          <form action={createItem} onClick={(e) => e.stopPropagation()} className="card w-full max-w-2xl">
            <input type="hidden" name="back" value={path} />
            <div className="flex items-center gap-2 border-b border-border px-5 py-3">
              <p className="text-[16px] font-semibold">Oluştur</p><span className="flex-1" />
              <button type="button" onClick={() => setOpen(false)} aria-label="Kapat" className="text-muted hover:text-ink"><X size={18} /></button>
            </div>
            <div className="max-h-[70vh] space-y-3 overflow-y-auto px-5 py-4">
              <p className="text-[12px] text-muted">Zorunlu alanlar * ile işaretli.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block"><span className="label">Alan *</span><select name="space_id" required defaultValue={defSpace} className="input">{spaces.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</select></label>
                <label className="block"><span className="label">İş tipi *</span><select name="type_code" defaultValue="TSK" className="input">{types.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select></label>
              </div>
              <label className="block"><span className="label">Özet *</span><input name="title" required autoFocus className="input" /></label>
              <label className="block"><span className="label">Açıklama</span><textarea name="description" rows={4} className="input" /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block"><span className="label">Atanan</span><select name="assignee_id" defaultValue="" className="input"><option value="">Otomatik (atanmamış)</option><option value={me}>Ben</option>{people.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}</select></label>
                <label className="block"><span className="label">Öncelik</span><select name="priority" defaultValue="normal" className="input"><option value="highest">En yüksek</option><option value="high">Yüksek</option><option value="normal">Normal</option><option value="low">Düşük</option></select></label>
                <label className="block"><span className="label">Üst iş (Parent)</span><input name="parent_key" placeholder="IST01-PRC-12" className="input font-mono" /></label>
                <label className="block"><span className="label">Etiketler</span><input name="labels" placeholder="acil, isg" className="input" /></label>
                <label className="block"><span className="label">Başlangıç</span><DateField name="start_date" className="input" /></label>
                <label className="block"><span className="label">Son tarih</span><DateField name="due_date" className="input" /></label>
              </div>
              <label className="block"><span className="label">Bağlı kayıtlar</span><input name="records" placeholder="WPS:03.02.04, PO-2026-0418" className="input" /></label>
            </div>
            <div className="flex items-center gap-3 border-t border-border px-5 py-3">
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="stay" value="1" /> Başka bir tane oluştur</label>
              <span className="flex-1" />
              <button type="button" onClick={() => setOpen(false)} className="btn-ghost">Vazgeç</button>
              <button className="btn-gold">Oluştur</button>
            </div>
          </form>
        </div>)}
    </>
  );
}
