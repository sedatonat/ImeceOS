import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { LIVE_LESSON, matchLessons } from '@/lib/lessons';
import { markLessonRead } from '@/lib/lesson-actions';
import { tx } from '@/lib/tx';

type Kind = 'mr' | 'rfq' | 'po';

/** Category codes and vendors of the record: MR category; RFQ category and invited vendors; PO vendor, its RFQ's and MRs' categories. */
async function contextOf(supabase: any, kind: Kind, id: string): Promise<{ cats: string[]; vendors: string[] }> {
  if (kind === 'mr') {
    const { data } = await supabase.from('mr').select('category_code').eq('id', id).maybeSingle();
    return { cats: [data?.category_code].filter(Boolean), vendors: [] };
  }
  if (kind === 'rfq') {
    const [{ data: r }, { data: v }] = await Promise.all([
      supabase.from('rfq').select('category_code').eq('id', id).maybeSingle(),
      supabase.from('rfq_vendors').select('vendor_id').eq('rfq_id', id),
    ]);
    return { cats: [r?.category_code].filter(Boolean), vendors: (v ?? []).map((x: any) => x.vendor_id).filter(Boolean) };
  }
  const { data: po } = await supabase.from('po').select('vendor_id, rfq_id, rfq(category_code)').eq('id', id).maybeSingle();
  const { data: lines } = await supabase.from('po_lines').select('mr_lines(mr(category_code))').eq('po_id', id).not('mr_line_id', 'is', null).limit(300);
  const cats = [po?.rfq?.category_code, ...(lines ?? []).map((l: any) => l.mr_lines?.mr?.category_code)].filter(Boolean);
  return { cats: Array.from(new Set(cats)), vendors: [po?.vendor_id].filter(Boolean) };
}

/**
 * Lessons learned reminder (W3-10) on MR, RFQ and PO pages: published lessons with the same category code or
 * vendor, each with an "I have read it" receipt for this record. Shows nothing when no lesson matches.
 */
export default async function LessonsPanel({ kind, id }: { kind: Kind; id: string }) {
  const { supabase } = await requireActive();
  const { cats, vendors } = await contextOf(supabase, kind, id);
  if (!cats.length && !vendors.length) return null;
  const sel = 'id, number, title, lesson, status, category_codes, vendor_id, source, source_ref';
  const codes = Array.from(new Set(cats.flatMap((c) => [c, c.toUpperCase()])));
  const [{ data: byCat }, { data: byVendor }] = await Promise.all([
    codes.length ? supabase.from('lessons_learned').select(sel).in('status', LIVE_LESSON).overlaps('category_codes', codes).limit(50) : Promise.resolve({ data: [] as any[] }),
    vendors.length ? supabase.from('lessons_learned').select(sel).in('status', LIVE_LESSON).in('vendor_id', vendors).limit(50) : Promise.resolve({ data: [] as any[] }),
  ]);
  const all = Array.from(new Map([...(byCat ?? []), ...(byVendor ?? [])].map((l: any) => [l.id, l])).values());
  const hits = matchLessons(all as any[], { categoryCodes: cats, vendorIds: vendors });
  if (!hits.length) return null;
  const ctx = `${kind}:${id}`;
  const { data: reads } = await supabase.from('lesson_reads').select('lesson_id, read_at').eq('context_ref', ctx).in('lesson_id', hits.map((h: any) => h.id));
  const readAt = new Map((reads ?? []).map((r: any) => [r.lesson_id, r.read_at]));
  return (
    <section className="card border-gold/40 p-4">
      <p className="text-[14px] font-semibold">{tx('Lessons learned on this topic ({a})', { a: hits.length })}</p>
      <ul className="mt-2 divide-y divide-border/60 text-sm">
        {hits.map((l: any) => (
          <li key={l.id} className="py-2">
            <Link href={`/app/site/ders?id=${l.id}`} className="font-medium hover:text-gold"><span className="code text-muted">{l.number}</span> {l.title}</Link>
            {l.lesson && <p className="mt-0.5 line-clamp-3 text-[12px] text-muted">{l.lesson}</p>}
            <div className="mt-1 flex items-center justify-end">
              {readAt.has(l.id)
                ? <span className="text-[11px] text-ok">{tx('Read')} · {fmtDate(readAt.get(l.id))}</span>
                : <form action={markLessonRead}><input type="hidden" name="lesson_id" value={l.id} /><input type="hidden" name="context_ref" value={ctx} /><button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('I have read it')}</button></form>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
