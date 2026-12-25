'use client';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Mail, FolderOpen, GitBranch, PackageCheck, ListChecks, Settings } from 'lucide-react';

type Item = { href: string; label: string; sep?: boolean };
type Mod = { key: string; label: string; icon: any; match: string; items: Item[]; count?: number };

/** Aconex module menu: Mail · Documents · Workflows · Supplier Documents · Tasks · Setup; a drop-down sub menu per module. The project picker is kept in a cookie. */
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
    { key: 'tasks', label: tx('My tasks'), icon: ListChecks, match: `${B}/tasks`, count: counts.tasks, items: [{ href: `${B}/tasks`, label: tx('My Tasks') }, { href: `${B}/tasks#mail`, label: tx('Mail awaiting reply') }, { href: `${B}/tasks#wf`, label: tx('Documents to review') }, { href: `${B}/tasks#sd`, label: tx('Supplier document tasks') }] },
    { key: 'mail', label: tx('Mail'), icon: Mail, match: `${B}/mail`, count: counts.mail, items: [
      { href: `${B}/mail/new`, label: tx('New mail (Blank Mail)') }, { href: `${B}/mail/new?type=TRN`, label: tx('New transmittal') }, { href: `${B}/mail/new?register=1`, label: tx('Register incoming mail (menu)') },
      { href: `${B}/mail?box=inbox`, label: tx('Mail inbox'), sep: true }, { href: `${B}/mail?box=sent`, label: tx('Sent mail') }, { href: `${B}/mail?box=draft`, label: tx('Draft mail') }, { href: `${B}/mail?box=all`, label: tx('All mail') },
    ] },
    { key: 'docs', label: tx('Documents'), icon: FolderOpen, match: `${B}/documents`, items: [
      { href: `${B}/documents`, label: tx('Document Register') }, { href: `${B}/documents/upload`, label: tx('Add / update documents') }, { href: `${B}/documents/upload?placeholder=1`, label: tx('Add placeholder') },
      { href: `${B}/prints`, label: tx('Prints on site') }, { href: `${B}/read`, label: tx('Read and understood') }, { href: `${B}/documents?activity=1`, label: tx('Recent document activity'), sep: true }, { href: `${B}/documents?view=received`, label: tx('Received by transmittal') },
    ] },
    { key: 'wf', label: tx('Workflows'), icon: GitBranch, match: `${B}/workflows`, count: counts.wf, items: [
      { href: `${B}/workflows?mine=1`, label: tx('Reviews assigned to me') }, { href: `${B}/workflows?initiated=1`, label: tx('Workflows I started') }, { href: `${B}/workflows`, label: tx('Search workflows') },
      { href: `${B}/workflows/new`, label: tx('Start workflow'), sep: true }, { href: `${B}/workflows/templates`, label: tx('Workflow templates') },
    ] },
    { key: 'sd', label: tx('Supplier documents'), icon: PackageCheck, match: `${B}/supplier`, count: counts.sd, items: [
      ...(home ? [{ href: `${B}/supplier`, label: tx('Active packages') }, { href: `${B}/supplier?status=draft`, label: tx('Draft packages') }, { href: `${B}/supplier/new`, label: tx('New document package') }] : []),
      { href: `${B}/supplier/items`, label: tx('Supplier documents (search)'), sep: home }, { href: `${B}/supplier/items?st=submission_required`, label: tx('Awaiting submission') },
    ] },
    { key: 'setup', label: tx('Settings'), icon: Settings, match: `${B}/settings`, items: [
      { href: `${B}/settings?tab=orgs`, label: tx('Companies and users') }, { href: `${B}/settings?tab=project`, label: tx('Project participants') }, { href: `${B}/settings?tab=types`, label: tx('Mail types') },
      { href: `${B}/settings?tab=lists`, label: tx('Fields and lists') }, { href: `${B}/settings?tab=sets`, label: tx('Review outcome sets') }, { href: `${B}/settings?tab=dist`, label: tx('Distribution rules') },
    ] },
  ];
  const setProject = (v: string) => {
    document.cookie = `dcc_p=${v}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    router.refresh();
  };
  return (
    <div ref={bar} className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
      <div className="flex flex-wrap items-center gap-1 px-2 sm:px-4">
        <label htmlFor="dcc-project" className="sr-only">{tx('Project')}</label>
        <select id="dcc-project" value={project} onChange={(e) => setProject(e.target.value)} className="my-1.5 me-2 h-8 max-w-[220px] rounded-md border border-border bg-canvas px-2 text-[13px] font-semibold">
          <option value="">{tx('All projects')}</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <nav aria-label={tx('DCC modules')} className="flex flex-wrap items-center">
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
