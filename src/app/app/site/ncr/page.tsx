import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { QrCode, ChevronRight, MapPinned } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { NCR_BASE, sevLabel, stageLabel, STAGES } from '@/lib/ncr';
import { Empty, Pill, toneOf } from '@/components/ui';
import { todayIst } from '@/lib/day';
import { findWords } from '@/lib/find-words';

const F: [string, string][] = L([['bana', 'Assigned to me'], ['ekip', 'My crews'], ['acik', 'Open'], ['gecikmis', 'Running late'], ['taslak', 'Drafts'], ['tum', 'All']]);

/** NCR list + "Start with QR". The list is filtered by assignee (person / crew) and stage. */
export default async function NcrList(props: { searchParams: Promise<{ f?: string; q?: string; p?: string; v?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const f = F.some(([k]) => k === searchParams.f) ? searchParams.f! : 'acik';
  const today = todayIst();
  const { data: myTeams } = await supabase.from('team_members').select('team_code').eq('user_id', user.id);
  let ids: string[] | null = null;
  if (f === 'bana' || f === 'ekip') {
    const q = f === 'bana' ? supabase.from('ncr_assignees').select('ncr_id').eq('kind', 'user').eq('ref', user.id)
      : supabase.from('ncr_assignees').select('ncr_id').eq('kind', 'team').in('ref', (myTeams ?? []).map((t) => t.team_code).concat('__none__'));
    const { data } = await q;
    ids = (data ?? []).map((x) => x.ncr_id).concat('00000000-0000-0000-0000-000000000000');
  }
  let q: any = supabase.from('ncr').select('id, number, title, severity, status, due_date, location, created_at, site_locations(code, name), projects(job_no), ncr_entries(count)').order('created_at', { ascending: false }).limit(300);
  if (ids) q = q.in('id', ids);
  if (f === 'acik' || f === 'bana' || f === 'ekip') q = q.not('status', 'in', '(closed,void,draft)');
  if (f === 'gecikmis') q = q.not('status', 'in', '(closed,void)').lt('due_date', today);
  if (f === 'taslak') q = q.eq('status', 'draft');
  if (searchParams.p) q = q.eq('project_id', searchParams.p);
  q = findWords(q, searchParams.q, ['number', 'title', 'location']);
  const [{ data: rows }, { data: projects }] = await Promise.all([q, supabase.from('projects').select('id, job_no, name').order('job_no')]);
  const board = searchParams.v === 'pano';
  const href = (k: string) => `?f=${k}${searchParams.p ? `&p=${searchParams.p}` : ''}${board ? '&v=pano' : ''}`;
  const view = (v?: string) => `?f=${f}${searchParams.p ? `&p=${searchParams.p}` : ''}${searchParams.q ? `&q=${encodeURIComponent(searchParams.q)}` : ''}${v ? `&v=${v}` : ''}`;
  const Card = ({ n, compact }: { n: any; compact?: boolean }) => {
    const late = n.due_date && n.due_date < today && !['closed', 'void'].includes(n.status);
    return (
      <Link href={`${NCR_BASE}/${n.id}`} className={`card flex gap-3 p-3 transition hover:border-layer/60 ${late ? 'border-danger/50' : ''}`}>
        {!compact && <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 text-[11px] text-muted"><b className="text-[15px] text-ink">{n.ncr_entries?.[0]?.count ?? 0}</b>{tx('entry')}</div>}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2"><span className="code text-muted">{n.number}</span><Pill tone={n.severity === 'critical' ? 'danger' : n.severity === 'major' ? 'warn' : 'muted'}>{sevLabel(n.severity)}</Pill></div>
          <p className={`mt-0.5 ${compact ? 'line-clamp-2 text-[13px]' : 'truncate text-[15px]'} font-semibold`}>{n.title}</p>
          <p className="truncate text-[12px] text-muted">{n.site_locations ? `${n.site_locations.code} · ${n.site_locations.name}` : n.location}{!compact && ` · ${stageLabel(n.status)}`}</p>
          {n.due_date && <p className={`mt-1 text-[11px] ${late ? 'font-semibold text-danger' : 'text-muted'}`}>{tx('Target date')}{' '}{fmtDate(n.due_date)}{late ? ' · ' + tx('late') : ''}</p>}
        </div>
        {!compact && <ChevronRight size={16} className="self-center text-muted" />}
      </Link>);
  };
  return (
    <div>
      <PageHead title={tx('Nonconformance reports (NCR)')} kicker={tx('Quality · detection by QR → chat → detail → closing')}>
        <Link href={`${NCR_BASE}/qr`} className="btn-ghost"><MapPinned size={15} />{tx('Room QR codes')}</Link>
        <Link href={`${NCR_BASE}/tara${searchParams.p ? `?p=${searchParams.p}` : ''}`} className="btn-gold"><QrCode size={15} />{tx('Open NCR by QR')}</Link>
      </PageHead>
      <div className="space-y-3 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-1.5">
          {F.map(([k, l]) => <Link key={k} href={href(k)} className={`rounded-lg px-3 py-1.5 text-[13px] ${k === f ? 'bg-ink text-canvas' : 'bg-surface-2 hover:bg-border'}`} scroll={false}>{l}</Link>)}
          <span className="seg ms-auto"><Link href={view()} className={board ? '' : 'on'}>{tx('List')}</Link><Link href={view('pano')} className={board ? 'on' : ''}>{tx('Life cycle')}</Link></span>
          <form className="flex flex-wrap gap-1.5">
            {board && <input type="hidden" name="v" value="pano" />}
            <input type="hidden" name="f" value={f} />
            <select name="p" defaultValue={searchParams.p ?? ''} aria-label={tx('Project')} className="input h-9 w-60 py-1 max-sm:w-full"><option value="">{tx('All projects')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
            <label htmlFor="ncr-q" className="sr-only">{tx('Search')}</label>
            <input id="ncr-q" name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('No, title, location')} className="input h-9 w-56 py-1 max-sm:w-auto max-sm:flex-1" />
            <button className="btn-ghost h-9 py-1">{tx('Search')}</button>
          </form>
        </div>
        {board ? (
          <div className="flex gap-3 overflow-x-auto pb-2">
            {STAGES.map((st) => { const col = (rows ?? []).filter((n: any) => n.status === st.key); return (
              <div key={st.key} className="flex w-[280px] shrink-0 flex-col rounded-2xl border border-border bg-surface-2/40">
                <div className="flex items-center gap-2 px-3 py-2.5"><span className={`h-2 w-2 rounded-full ${({ ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger', gold: 'bg-gold', info: 'bg-accent', muted: 'bg-muted' } as const)[toneOf(st.key)]}`} /><b className="flex-1 text-[13px]">{st.label}</b><span className="rounded-full bg-surface px-2 text-[11px] text-muted">{col.length}</span></div>
                <p className="px-3 pb-2 text-[11px] text-muted">{st.owner}</p>
                <div className="flex-1 space-y-2 px-2 pb-2">{col.map((n: any) => <Card key={n.id} n={n} compact />)}{!col.length && <p className="px-2 py-6 text-center text-[12px] text-muted/70">{tx('Empty')}</p>}</div>
              </div>); })}
          </div>
        ) : (
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{(rows ?? []).map((n: any) => <Card key={n.id} n={n} />)}</div>
        )}
        {!rows?.length && !board && <Empty title={tx('No NCR matches this filter')} text={tx('You can open an NCR on site by scanning the room QR code.')} action={<Link href={`${NCR_BASE}/tara`} className="btn-gold"><QrCode size={15} />{tx('Open NCR by QR')}</Link>} />}
      </div>
    </div>
  );
}
