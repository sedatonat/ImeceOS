import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { NCR_BASE, LOC_KIND } from '@/lib/ncr';
import { renewQr, bulkLocations } from '../actions';

/** Room QR codes: pick a floor → tick rooms → generate and print labels for the selected ones.
 *  The QR holds a short address (/q/<code>): opens in the app if installed, otherwise on the web. */
export default async function MahalQR(props: { searchParams: Promise<{ p?: string; kat?: string; f?: string; ok?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['site_locations']);
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  const pid = searchParams.p ?? projects?.[0]?.id;
  const { data: all } = pid ? await supabase.from('site_locations').select('*').eq('project_id', pid).order('code') : { data: [] as any[] };
  const floors = (all ?? []).filter((l) => l.kind === 'floor' || l.kind === 'block');
  const under = (id: string): string[] => (all ?? []).filter((l) => l.parent_id === id).flatMap((l) => [l.id, ...under(l.id)]);
  let rows = searchParams.kat ? (all ?? []).filter((l) => under(searchParams.kat!).includes(l.id)) : (all ?? []);
  if (searchParams.f === 'yok') rows = rows.filter((l) => !l.qr_printed_at);
  if (searchParams.f === 'mahal') rows = rows.filter((l) => l.kind === 'room');
  const kind = (k: string) => LOC_KIND.find(([a]) => a === k)?.[1] ?? k;
  const href = (o: Record<string, string | undefined>) => '?' + new URLSearchParams(Object.entries({ p: pid, kat: searchParams.kat, f: searchParams.f, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  return (
    <div>
      <PageHead title={tx('Room QR codes')} kicker={tx('NCR · location labels')}>
        <Link href={`${NCR_BASE}/lokasyonlar${pid ? `?p=${pid}` : ''}`} className="btn-ghost">{tx('Location tree · plans')}</Link>
      </PageHead>
      <div className="grid gap-5 p-4 md:p-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <form className="flex flex-wrap gap-2">
            <select name="p" defaultValue={pid} aria-label={tx('Project')} className="input h-10 w-auto">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
            <select name="kat" defaultValue={searchParams.kat ?? ''} aria-label={tx('Block / floor')} className="input h-10 w-auto"><option value="">{tx('All locations')}</option>{floors.map((l) => <option key={l.id} value={l.id}>{kind(l.kind)} · {l.code} {l.name}</option>)}</select>
            <button className="btn-ghost">{tx('Show')}</button>
          </form>
          <div className="flex flex-wrap gap-1.5">
            {[['', tx('All')], ['mahal', tx('Rooms only')], ['yok', tx('QR not printed')]].map(([k, l]) => <Link key={k} href={href({ f: k || undefined })} className={`rounded-lg px-3 py-1.5 text-[12px] ${(searchParams.f ?? '') === k ? 'bg-ink text-canvas' : 'bg-surface-2'}`}>{l}</Link>)}
          </div>
          <form action={`/api/label/secili/${pid}`} method="get" target="_blank" className="card overflow-x-auto p-2">
            <table className="tbl min-w-[560px]">
              <thead><tr><th className="w-8"><span className="sr-only">{tx('Pick')}</span></th><th>{tx('Code')}</th><th>{tx('Name')}</th><th>{tx('Type / kind')}</th><th>{tx('QR')}</th><th /></tr></thead>
              <tbody>{rows.map((l) => (
                <tr key={l.id}>
                  <td><input type="checkbox" name="ids" value={l.id} defaultChecked={!l.qr_printed_at && l.kind === 'room'} aria-label={tx('Select {v0}', { v0: l.code })} className="h-5 w-5 accent-[rgb(var(--c-gold))]" /></td>
                  <td className="font-semibold">{l.code}</td><td>{l.name}</td><td className="text-[13px] text-muted">{kind(l.kind)}</td>
                  <td>{l.qr_printed_at ? <span className="pill border-ok/50 text-ok">{tx('Printed')}{' '}{fmtDate(l.qr_printed_at)} · {l.qr_scans}{' '}{tx('scans')}</span> : <span className="pill border-warn/50 text-warn">{tx('Not printed')}</span>}{l.qr_rev > 1 && <span className="ms-1 text-[11px] text-muted">{tx('rev')}{' '}{l.qr_rev}</span>}</td>
                  <td className="whitespace-nowrap text-end text-[12px]"><a href={`/api/label/lokasyon/${l.id}`} target="_blank" className="text-gold">{tx('Single label')}</a></td>
                </tr>))}</tbody>
            </table>
            {!rows.length && <p className="p-3 text-[13px] text-muted">{tx('No locations match this filter. Add rooms in bulk from the right.')}</p>}
            <div className="flex flex-wrap items-center gap-3 border-t border-border p-3">
              <fieldset className="flex flex-wrap gap-1.5"><legend className="sr-only">{tx('Label size')}</legend>
                {[['50', '50×50 mm'], ['70', '70×100 mm'], ['a4', tx('A4 · 8-up')]].map(([k, l]) => <label key={k} className="cursor-pointer"><input type="radio" name="s" value={k} defaultChecked={k === '70'} className="peer sr-only" /><span className="block rounded-lg border border-border px-3 py-1.5 text-[13px] peer-checked:border-gold peer-checked:text-gold">{l}</span></label>)}
              </fieldset>
              <button className="btn-gold ms-auto">{tx('Generate and print QR for selected')}</button>
            </div>
          </form>
          <p className="text-[12px] text-muted">{tx('Renewal (lost label): from the room\'s card in the row or from below. The old code of a renewed label no longer opens.')}</p>
          <div className="flex flex-wrap gap-1.5">{rows.filter((l) => l.qr_printed_at).slice(0, 12).map((l) => <May key={l.id} write={may('site_locations')}><form key={l.id} action={renewQr}><input type="hidden" name="id" value={l.id} /><button className="rounded-lg border border-border px-2 py-1 text-[12px] text-muted hover:border-warn hover:text-warn">{tx('Renew QR ·')}{' '}{l.code}</button></form></May>)}</div>
        </div>
        <div className="space-y-4">
          <section className="card p-4">
            <p className="kicker">{tx('What happens when a QR is scanned')}</p>
            <ol className="mt-3 space-y-2 text-[13px]">
              <li><b>1.</b>{' '}{tx('The phone camera reads the short address:')}{' '}<code className="text-[12px]">{site.replace(/^https?:\/\//, '')}/q/7f3a…</code></li>
              <li><b>2.</b>{' '}{tx('If the app is installed, iOS (Universal Link) and Android (App Link) open this address')}{' '}<b>{tx('in the app')}</b>{' '}.</li>
              <li><b>3.</b>{' '}{tx('If it is not installed, the same address')}{' '}<b>{tx('opens the web page')}</b>{' '}{tx('; if there is no session, it returns to the same room after sign-in.')}</li>
              <li><b>4.</b>{' '}{tx('Printed labels do not change even if the app is installed later.')}</li>
            </ol>
          </section>
          {pid && (
            <May write={may('site_locations')} hide><form action={bulkLocations} className="card grid gap-2 p-4">
              <p className="font-semibold">{tx('Add rooms in bulk')}</p>
              <p className="text-[12px] text-muted">{tx('Copy and paste from Excel. Each line:')}{' '}<code>{tx('code; name; parent code; type')}</code>{' '}{tx('(type: block, floor, room, zone). The parent code must be in earlier lines or in the existing tree.')}</p>
              <input type="hidden" name="project_id" value={pid} />
              <label htmlFor="bulk" className="sr-only">{tx('Rows')}</label>
              <textarea id="bulk" name="rows" rows={7} placeholder={tx('A; Block A;; block A-03; 3rd Floor; A; floor A-03-312; Room 3.12 Wet area; A-03; room')} className="input font-mono text-[12px]" />
              <button className="btn-gold">{tx('Add')}</button>
            </form></May>)}
        </div>
      </div>
    </div>
  );
}
