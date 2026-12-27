import { tx } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { NCR_BASE } from '@/lib/ncr';
import QrScanner from './QrScanner';
import { createNcr } from '../actions';

/** Flow 1 · Start with QR: scan the label → location is recognised. Without a QR, search or type it. */
export default async function Tara(props: { searchParams: Promise<{ q?: string; p?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const q = searchParams.q?.trim();
  const [{ data: projects }, { data: hits }] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    q ? supabase.from('site_locations').select('qr_token, code, name, projects(job_no)').or(`code.ilike.%${q.replace(/[%_,()*]/g, ' ')}%,name.ilike.%${q.replace(/[%_,()*]/g, ' ')}%`).order('code').limit(20) : Promise.resolve({ data: null }),
  ]);
  return (
    <div>
      <PageHead title={tx('Scan location QR')} kicker={tx('NCR · step 1')}>
        <Link href={NCR_BASE} className="btn-ghost">{tx('NCR list')}</Link>
      </PageHead>
      <div className="mx-auto max-w-xl space-y-5 p-6">
        <QrScanner />
        <p className="text-center text-[13px] text-muted">{tx('Frame the code on the door, column or equipment label.')}</p>
        <section className="card space-y-3 p-4">
          <form className="flex gap-2">
            <label htmlFor="loc-q" className="sr-only">{tx('Location code or name')}</label>
            <input id="loc-q" name="q" defaultValue={q ?? ''} placeholder={tx('No QR? Type code or name (e.g. A-03-312)')} className="input" />
            <button className="btn-ghost">{tx('Search')}</button>
          </form>
          {hits && (hits.length ? (
            <ul className="divide-y divide-border">
              {hits.map((h: any) => <li key={h.qr_token}><Link href={`${NCR_BASE}/lok/${h.qr_token}`} className="flex justify-between gap-3 py-2.5 text-[14px] hover:text-gold"><span><b>{h.code}</b> · {h.name}</span><span className="text-muted">{h.projects?.job_no}</span></Link></li>)}
            </ul>) : <p className="text-[13px] text-muted">{tx('No matching location. You can open it by typing below.')}</p>)}
        </section>
        <form action={createNcr} className="card grid gap-3 p-4">
          <p className="font-semibold">{tx('Type the location manually')}</p>
          <label className="text-[12px] text-muted">{tx('Project')}<select name="project_id" defaultValue={searchParams.p ?? projects?.[0]?.id} className="input mt-1">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
          <label className="text-[12px] text-muted">{tx('Site location')}<input name="location" required placeholder={tx('e.g. Block A 3rd floor corridor')} className="input mt-1" /></label>
          <button className="btn-gold">{tx('Open NCR at this location')}</button>
        </form>
        <p className="text-center text-[12px] text-muted"><Link href={`${NCR_BASE}/lokasyonlar`} className="text-gold">{tx('Locations and QR labels →')}</Link></p>
      </div>
    </div>
  );
}
