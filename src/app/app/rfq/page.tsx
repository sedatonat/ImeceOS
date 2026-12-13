import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { createRfq } from './actions';

export default async function RfqList({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  const [{ data: projects }, { data: cats }] = await Promise.all([supabase.from('projects').select('id, job_no').order('job_no'), supabase.from('category_codes').select('code, name').order('code')]);
  return (
    <div>
      <PageHead title="Teklif talepleri (RFQ)" kicker="Onaylı MR'dan açılır · teklifçi daveti · teknik + ticari değerlendirme · kalem bazında ödül · ödülden PO">
        <a href="#mrsiz" className="btn-ghost">+ MR'sız RFQ</a>
        <Link href="/app/requisitions?f_status=approved" className="btn-gold">Onaylı MR'dan RFQ aç</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <DataGrid supabase={supabase} def={GRIDS.rfq} sp={searchParams} />
        <details id="mrsiz" className="card p-4"><summary className="cursor-pointer text-sm text-gold">+ MR'sız RFQ aç (fiyat araştırması, çerçeve anlaşma hazırlığı)</summary>
          <form action={createRfq} className="mt-3 grid gap-2 sm:grid-cols-5">
            <input name="title" required placeholder="Başlık" className="input sm:col-span-2" />
            <select name="project_id" className="input">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select>
            <select name="category_code" className="input"><option value="">Kategori</option>{(cats ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</select>
            <DateField name="due_date" className="input" />
            <button className="btn-gold sm:col-span-5 sm:w-40">Oluştur</button>
          </form></details>
      </div>
    </div>
  );
}
