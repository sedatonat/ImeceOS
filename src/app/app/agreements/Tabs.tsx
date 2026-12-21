import Link from 'next/link';
import { tx } from '@/lib/tx';

/** Authorized / Not registered / All (for the chosen project) and the "Active BA" switch. */
export default function BaTabs({ path, sp, projects }: { path: string; sp: Record<string, string | undefined>; projects: any[] }) {
  const href = (patch: Record<string, string>) => `${path}?${new URLSearchParams(Object.entries({ ...sp, ...patch, p: '' }).filter(([, v]) => v) as [string, string][])}`;
  const tab = sp.tab ?? 'all';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <form method="get" className="flex items-center gap-2">
        {sp.tab && <input type="hidden" name="tab" value={sp.tab} />}{sp.active && <input type="hidden" name="active" value={sp.active} />}
        <select name="prj" defaultValue={sp.prj} className="input !py-1">{projects.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
        <button className="btn-ghost !py-1">{tx('Show')}</button>
      </form>
      <span className="seg">{[['auth', tx('Authorized')], ['notreg', tx('Not registered')], ['all', tx('All')]].map(([k, l]) => <Link key={k} href={href({ tab: k })} className={tab === k ? 'on' : ''}>{l}</Link>)}</span>
      <Link href={href({ active: sp.active === '1' ? '' : '1' })} role="switch" aria-checked={sp.active === '1'} className={`btn-ghost !py-1 ${sp.active === '1' ? 'border-gold/60 text-gold' : ''}`}>{sp.active === '1' ? '● ' : '○ '}{tx('Active BA')}</Link>
    </div>
  );
}
