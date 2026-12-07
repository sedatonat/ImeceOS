'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Mail, FolderOpen, GitBranch, PackageCheck, ListChecks, Settings } from 'lucide-react';

type Item = { href: string; label: string; sep?: boolean };
type Mod = { key: string; label: string; icon: any; match: string; items: Item[]; count?: number };

/** Aconex modül menüsü: Mail · Documents · Workflows · Supplier Documents · Tasks · Setup; her modülde açılır alt menü. Proje seçici çerezde tutulur. */
export default function ModuleBar({ projects, project, counts, home }: { projects: { id: string; label: string }[]; project: string; counts: { mail: number; wf: number; sd: number; tasks: number }; home: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => { setOpen(null); }, [path]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(null); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const B = '/app/dcc';
  const mods: Mod[] = [
    { key: 'tasks', label: 'Görevlerim', icon: ListChecks, match: `${B}/tasks`, count: counts.tasks, items: [{ href: `${B}/tasks`, label: 'Görevlerim (My Tasks)' }, { href: `${B}/tasks#mail`, label: 'Cevap beklenen yazılar' }, { href: `${B}/tasks#wf`, label: 'İncelemem gereken dokümanlar' }, { href: `${B}/tasks#sd`, label: 'Tedarikçi doküman işleri' }] },
    { key: 'mail', label: 'Yazışma', icon: Mail, match: `${B}/mail`, count: counts.mail, items: [
      { href: `${B}/mail/new`, label: 'Yeni yazı (Blank Mail)' }, { href: `${B}/mail/new?type=TRN`, label: 'Yeni transmittal' }, { href: `${B}/mail/new?register=1`, label: 'Gelen yazıyı kaydet (Register)' },
      { href: `${B}/mail?box=inbox`, label: 'Gelen kutusu (Inbox)', sep: true }, { href: `${B}/mail?box=sent`, label: 'Gönderilen (Sent)' }, { href: `${B}/mail?box=draft`, label: 'Taslaklar (Drafts)' }, { href: `${B}/mail?box=all`, label: 'Tümü (All)' },
    ] },
    { key: 'docs', label: 'Dokümanlar', icon: FolderOpen, match: `${B}/documents`, items: [
      { href: `${B}/documents`, label: 'Kayıt defteri (Document Register)' }, { href: `${B}/documents/upload`, label: 'Doküman ekle / güncelle' }, { href: `${B}/documents/upload?placeholder=1`, label: 'Yer tutucu ekle (Placeholder)' },
      { href: `${B}/documents?activity=1`, label: 'Son doküman hareketleri', sep: true }, { href: `${B}/documents?view=received`, label: 'Transmittal ile gelenler' },
    ] },
    { key: 'wf', label: 'İş akışları', icon: GitBranch, match: `${B}/workflows`, count: counts.wf, items: [
      { href: `${B}/workflows?mine=1`, label: 'Bana atanan incelemeler' }, { href: `${B}/workflows?initiated=1`, label: 'Başlattığım iş akışları' }, { href: `${B}/workflows`, label: 'İş akışı ara (Search)' },
      { href: `${B}/workflows/new`, label: 'İş akışı başlat', sep: true }, { href: `${B}/workflows/templates`, label: 'Şablonlar (Workflow Templates)' },
    ] },
    { key: 'sd', label: 'Tedarikçi dokümanları', icon: PackageCheck, match: `${B}/supplier`, count: counts.sd, items: [
      ...(home ? [{ href: `${B}/supplier`, label: 'Aktif paketler' }, { href: `${B}/supplier?status=draft`, label: 'Taslak paketler' }, { href: `${B}/supplier/new`, label: 'Yeni paket (Package)' }] : []),
      { href: `${B}/supplier/items`, label: 'Tedarikçi dokümanları (arama)', sep: home }, { href: `${B}/supplier/items?st=submission_required`, label: 'Sunum bekleyenler' },
    ] },
    { key: 'setup', label: 'Ayarlar', icon: Settings, match: `${B}/settings`, items: [
      { href: `${B}/settings?tab=orgs`, label: 'Firmalar ve kullanıcılar' }, { href: `${B}/settings?tab=project`, label: 'Proje katılımcıları' }, { href: `${B}/settings?tab=types`, label: 'Yazışma türleri' },
      { href: `${B}/settings?tab=lists`, label: 'Alanlar ve listeler' }, { href: `${B}/settings?tab=sets`, label: 'İnceleme sonuç setleri' }, { href: `${B}/settings?tab=dist`, label: 'Dağıtım kuralları' },
    ] },
  ];
  const setProject = (v: string) => {
    document.cookie = `dcc_p=${v}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    router.refresh();
  };
  return (
    <div ref={bar} className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
      <div className="flex flex-wrap items-center gap-1 px-2 sm:px-4">
        <label htmlFor="dcc-project" className="sr-only">Proje</label>
        <select id="dcc-project" value={project} onChange={(e) => setProject(e.target.value)} className="my-1.5 me-2 h-8 max-w-[220px] rounded-md border border-border bg-canvas px-2 text-[13px] font-semibold">
          <option value="">Tüm projeler</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <nav aria-label="DCC modülleri" className="flex flex-wrap items-center">
          {mods.map((m) => {
            const on = path.startsWith(m.match);
            const Icon = m.icon;
            return (
              <div key={m.key} className="relative">
                <button type="button" aria-expanded={open === m.key} onClick={() => setOpen(open === m.key ? null : m.key)}
                  className={`flex h-10 items-center gap-1.5 border-b-2 px-3 text-[13px] ${on ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
                  <Icon size={14} />{m.label}
                  {m.count ? <span className="rounded-full bg-gold px-1.5 text-[10px] font-semibold text-on-gold">{m.count}</span> : null}
                  <ChevronDown size={12} />
                </button>
                {open === m.key && (
                  <ul className="absolute start-0 top-full z-40 min-w-[240px] rounded-b-xl border border-border bg-surface p-1 shadow-xl">
                    {m.items.map((i) => (
                      <li key={i.href} className={i.sep ? 'mt-1 border-t border-border pt-1' : ''}>
                        <Link href={i.href} className="block rounded-lg px-3 py-1.5 text-[13px] hover:bg-surface-2">{i.label}</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
