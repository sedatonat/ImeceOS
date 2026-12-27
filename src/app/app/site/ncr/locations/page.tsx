import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { NCR_BASE, LOC_KIND } from '@/lib/ncr';
import { saveLocation, deleteLocation } from '../actions';
import PlanUpload from './PlanUpload';
import DeleteButton from '@/components/DeleteButton';

/** Location tree (Block › Floor › Room), QR labels and floor plans. */
export default async function Lokasyonlar(props: { searchParams: Promise<{ p?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['site_locations', 'site_plans']);
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  const pid = searchParams.p ?? projects?.[0]?.id;
  const [{ data: locs }, { data: plans }] = pid ? await Promise.all([
    supabase.from('site_locations').select('*').eq('project_id', pid).order('code'),
    supabase.from('site_plans').select('id, title, rev, location_id, is_current, created_at').eq('project_id', pid).order('created_at', { ascending: false }),
  ]) : [{ data: [] as any[] }, { data: [] as any[] }];
  const byParent = (id: string | null) => (locs ?? []).filter((l) => l.parent_id === id);
  const kind = (k: string) => LOC_KIND.find(([a]) => a === k)?.[1] ?? k;
  const Tree = ({ parent, depth }: { parent: string | null; depth: number }) => (
    <>{byParent(parent).map((l) => (
      <div key={l.id}>
        <div className="flex items-center gap-2 border-b border-border/60 py-2 text-[14px]" style={{ paddingLeft: depth * 20 }}>
          <span className="pill border-border text-muted">{kind(l.kind)}</span>
          <b>{l.code}</b><span className="min-w-0 flex-1 truncate">{l.name}</span>
          {(plans ?? []).some((p) => p.location_id === l.id && p.is_current) && <span className="text-[11px] text-ok">{tx('has plan')}</span>}
          <Link href={`${NCR_BASE}/lok/${l.qr_token}`} className="text-[12px] text-gold">{tx('View')}</Link>
          <a href={`/api/label/lokasyon/${l.id}`} target="_blank" className="text-[12px] text-gold">{tx('QR')}</a>
          <May write={may('site_locations')}><form action={deleteLocation}><input type="hidden" name="id" value={l.id} /><DeleteButton what={`${l.code} ${l.name}`} className="text-[12px] text-muted hover:text-danger">{tx('Delete')}</DeleteButton></form></May>
        </div>
        <Tree parent={l.id} depth={depth + 1} />
      </div>))}</>
  );
  return (
    <div>
      <PageHead title={tx('Locations · QR · floor plans')} kicker={tx('NCR · site location tree')}>
        <Link href={NCR_BASE} className="btn-ghost">{tx('NCR list')}</Link>
        {pid && <a href={`/api/label/locations/${pid}`} target="_blank" className="btn-gold">{tx('Print all QR labels')}</a>}
      </PageHead>
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="card p-4">
          <form className="mb-3 flex gap-2"><select name="p" defaultValue={pid} aria-label={tx('Project')} className="input max-w-sm">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>
          {locs?.length ? <Tree parent={null} depth={0} /> : <p className="text-[13px] text-muted">{tx('No locations in this project. Add from the right: first block, then floor, then room.')}</p>}
        </section>
        <div className="space-y-4">
          {pid && (
            <May write={may('site_locations')}><form action={saveLocation} className="card grid gap-2 p-4 sm:grid-cols-2">
              <p className="font-semibold sm:col-span-2">{tx('Add location')}</p>
              <input type="hidden" name="project_id" value={pid} />
              <label className="text-[12px] text-muted">{tx('Parent location')}<select name="parent_id" className="input mt-1"><option value="">{tx('— (top level)')}</option>{(locs ?? []).map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</select></label>
              <label className="text-[12px] text-muted">{tx('Type / kind')}<select name="kind" defaultValue="room" className="input mt-1">{LOC_KIND.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label className="text-[12px] text-muted">{tx('Code *')}<input name="code" required placeholder="A-03-312" className="input mt-1" /></label>
              <label className="text-[12px] text-muted">{tx('Name *')}<input name="name" required placeholder={tx('Room 3.12 Wet area')} className="input mt-1" /></label>
              <button className="btn-gold sm:col-span-2">{tx('Add')}</button>
            </form></May>)}
          {pid && (
            <section className="card space-y-3 p-4">
              <p className="font-semibold">{tx('Upload floor plan')}</p>
              <p className="text-[12px] text-muted">{tx('Link the plan to the floor node; pins can be placed in all rooms on that floor. When a new revision is uploaded the old one is archived.')}</p>
              <May write={may('site_plans')} hide><PlanUpload projectId={pid} locations={(locs ?? []).map((l) => ({ id: l.id, label: `${l.code} · ${l.name}` }))} /></May>
              <ul className="divide-y divide-border text-[13px]">{(plans ?? []).map((p) => <li key={p.id} className="flex justify-between py-1.5"><span>{p.title}{' '}{tx('· Rev.')}{' '}{p.rev}</span><span className={p.is_current ? 'text-ok' : 'text-muted'}>{p.is_current ? tx('current') : tx('archived')}</span></li>)}</ul>
            </section>)}
        </div>
      </div>
    </div>
  );
}
