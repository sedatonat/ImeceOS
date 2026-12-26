import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Building2, Wallet, ShieldAlert, FolderKanban } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Stat, StatGrid, Section, Pill, Bar, Empty, More } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { loadEff } from '@/lib/perms';
import { portfolioData, money, LEVEL } from '@/lib/portfolio';
import { fmtDateS } from '@/lib/format';
import Lobby from '@/components/Lobby';
import { tx } from '@/lib/tx';

/**
  * Top Management · Projects: first screen at sign-in (Top Management role). Status of all projects, budget, pending decisions.
  * Clicking a project row opens the project board, and from there the department board.
 */
export default async function Yonetim() {
  const { supabase, user, profile } = await requireActive();
  const eff = await loadEff(supabase, user.id, profile.role);
  if (!eff.admin && !eff.roles.includes('top_management') && !eff.roles.includes('general_manager')) redirect('/app');
  const d = await portfolioData(supabase);
  const used = d.sum.budget > 0 ? Math.round((d.sum.spent / d.sum.budget) * 100) : null;
  return (
    <div>
      <PageHead title={tx('Projects')} kicker={tx('Top Management')} sub={tx('Status and budget of all projects and pending decisions.')}>
        <Link href="/app?modul=1" className="btn-ghost">{tx('Modules')}</Link>
        <Link href="/app/projects" className="btn-ghost">{tx('Project list')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat icon={FolderKanban} label={tx('Active projects')} value={d.sum.active} sub={d.sum.risky + d.sum.critical ? tx('{r} at risk · {c} critical', { r: d.sum.risky, c: d.sum.critical }) : tx('All healthy')} tone={d.sum.critical ? 'danger' : d.sum.risky ? 'warn' : 'ok'} />
          <Stat icon={Wallet} label={tx('Total budget')} value={d.sum.budget ? money(d.sum.budget, d.cur) : '—'} sub={d.sum.budget ? tx('Including approved changes') : tx('No budget lines entered')} />
          <Stat icon={Building2} label={tx('Actual cost to date')} value={d.sum.budget ? money(d.sum.spent, d.cur) : '—'} sub={used != null ? tx('{p}% of budget', { p: used }) : tx('No invoice data')} href="/app/cost/invoices" bar={used != null ? { v: Math.min(used, 100), max: 100 } : undefined} tone={used != null && used > 100 ? 'danger' : used != null && used > 90 ? 'warn' : undefined} />
          <Stat icon={ShieldAlert} label={tx('NCRs still open')} value={d.sum.ncrOpen} sub={d.sum.ncrLate ? tx('{n} past due', { n: d.sum.ncrLate }) : tx('None past due')} tone={d.sum.ncrLate ? 'danger' : undefined} href="/app/site/ncr" />
        </StatGrid>
        {d.rows.length > 1 && (
          <nav aria-label={tx('Choose project')} className="tabrow gap-2 pb-1">
            <span className="chip shrink-0 !border-gold/60 !text-ink">{tx('All projects')}</span>
            {d.rows.filter((p) => p.active).map((p) => <Link key={p.id} href={`/app/management/${p.id}`} className="chip shrink-0 hover:border-gold">{p.job_no} · {p.name}</Link>)}
          </nav>)}
        <Lobby />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
          <Section title={tx('Projects')} sub={tx('Click a project name to open its board')} pad={false} action={<More href="/app/projects">{tx('Master data')}</More>}>
            {d.rows.length === 0 ? <Empty title={tx('No projects yet')} text={tx('Add projects under Master data › Projects.')} /> : (
              <div className="overflow-x-auto"><table className="tbl">
                <thead><tr><th>{tx('Project')}</th><th className="min-w-[150px]">{tx('Budget use')}</th><th className="text-end">{tx('Open MRs')}</th><th className="text-end">{tx('Awaiting approval')}</th><th className="text-end">NCR</th><th>{tx('Status')}</th></tr></thead>
                <tbody>{d.rows.map((p) => (
                  <tr key={p.id} className={p.active ? '' : 'opacity-60'}>
                    <td><Link href={`/app/management/${p.id}`} className="hover:underline"><span className="font-mono text-[11px] text-muted">{p.job_no}</span><div className="font-medium">{p.name}</div></Link></td>
                    <td>{p.usedPct != null ? <div><Bar value={Math.min(p.usedPct, 100)} max={100} tone={p.usedPct > 100 ? 'danger' : p.usedPct > 90 ? 'warn' : 'gold'} /><p className="mt-1 text-[11px] text-muted">{tx('{p}%', { p: p.usedPct })} ·  {money(p.spent, d.cur)} / {money(p.budget, d.cur)}</p></div> : <span className="text-muted">{tx('No budget')}</span>}</td>
                    <td className="num">{p.mrOpen || '—'}</td>
                    <td className="num">{p.poWait + p.hkWait || '—'}</td>
                    <td className="num">{p.ncrOpen ? <span className={p.ncrLate ? 'text-danger' : ''}>{p.ncrOpen}{p.ncrLate ? ` (${tx('{n} overdue', { n: p.ncrLate })})` : ''}</span> : '—'}</td>
                    <td>{p.active ? <Pill tone={LEVEL[p.level].tone}>{LEVEL[p.level].label}</Pill> : <Pill tone="muted">{tx('Inactive')}</Pill>}</td>
                  </tr>))}</tbody>
              </table></div>)}
          </Section>
          <Section title={tx('Pending decisions')} sub={tx('{n} records', { n: d.waiting.length })} pad={false} action={<More href="/app/approvals?v=all">{tx('Approvals')}</More>}>
            {d.waiting.length === 0 ? <Empty compact title={tx('No pending decisions')} text={tx('No MR, PO or progress payment waiting in the approval chain.')} /> : (
              <ul className="divide-y divide-border/70">{d.waiting.slice(0, 8).map((w) => (
                <li key={w.key}><Link href={w.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                  <span className="rounded border border-border px-1.5 font-mono text-[10px] text-muted">{w.kind}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{w.label}</span><span className="block truncate text-[12px] text-muted">{w.project}{w.sub ? ` · ${w.sub}` : ''}</span></span>
                  <span className="shrink-0 text-[11px] text-muted">{w.when ? fmtDateS(w.when) : ''}</span>
                </Link></li>))}</ul>)}
          </Section>
        </div>
      </div>
    </div>
  );
}
