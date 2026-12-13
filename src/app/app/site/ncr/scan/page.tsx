import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { NCR_BASE } from '@/lib/ncr';
import QrScanner from './QrScanner';
import { createNcr } from '../actions';

/** Akış 1 · QR ile başla: etiketi okut → lokasyon tanınır. QR yoksa ara veya elle yaz. */
export default async function Tara({ searchParams }: { searchParams: { q?: string; p?: string } }) {
  const { supabase } = await requireActive();
  const q = searchParams.q?.trim();
  const [{ data: projects }, { data: hits }] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    q ? supabase.from('site_locations').select('qr_token, code, name, projects(job_no)').or(`code.ilike.%${q.replace(/[%_,()*]/g, ' ')}%,name.ilike.%${q.replace(/[%_,()*]/g, ' ')}%`).order('code').limit(20) : Promise.resolve({ data: null }),
  ]);
  return (
    <div>
      <PageHead title="Lokasyon QR'ını tara" kicker="NCR · 1. adım">
        <Link href={NCR_BASE} className="btn-ghost">NCR listesi</Link>
      </PageHead>
      <div className="mx-auto max-w-xl space-y-5 p-6">
        <QrScanner />
        <p className="text-center text-[13px] text-muted">Kapı, kolon veya ekipman etiketindeki kodu çerçeveye getirin.</p>
        <section className="card space-y-3 p-4">
          <form className="flex gap-2">
            <label htmlFor="loc-q" className="sr-only">Lokasyon kodu veya adı</label>
            <input id="loc-q" name="q" defaultValue={q ?? ''} placeholder="QR yok mu? Kod veya ad yaz (örn. A-03-312)" className="input" />
            <button className="btn-ghost">Ara</button>
          </form>
          {hits && (hits.length ? (
            <ul className="divide-y divide-border">
              {hits.map((h: any) => <li key={h.qr_token}><Link href={`${NCR_BASE}/lok/${h.qr_token}`} className="flex justify-between gap-3 py-2.5 text-[14px] hover:text-gold"><span><b>{h.code}</b> · {h.name}</span><span className="text-muted">{h.projects?.job_no}</span></Link></li>)}
            </ul>) : <p className="text-[13px] text-muted">Eşleşen lokasyon yok. Aşağıdan elle yazarak açabilirsiniz.</p>)}
        </section>
        <form action={createNcr} className="card grid gap-3 p-4">
          <p className="font-semibold">Lokasyonu elle yaz</p>
          <label className="text-[12px] text-muted">Proje<select name="project_id" defaultValue={searchParams.p ?? projects?.[0]?.id} className="input mt-1">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
          <label className="text-[12px] text-muted">Lokasyon<input name="location" required placeholder="Örn. A Blok 3. kat koridor" className="input mt-1" /></label>
          <button className="btn-gold">Bu lokasyonda NCR aç</button>
        </form>
        <p className="text-center text-[12px] text-muted"><Link href={`${NCR_BASE}/lokasyonlar`} className="text-gold">Lokasyonlar ve QR etiketleri →</Link></p>
      </div>
    </div>
  );
}
