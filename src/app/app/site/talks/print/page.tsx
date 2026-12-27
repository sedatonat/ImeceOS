import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { topicPoints, topicTitle, type Topic } from '@/lib/site-day';
import { loadCrews } from '@/lib/site-day-server';
import { tx, uiLang } from '@/lib/tx';
import PrintButton from '../../../reports/vendor-suggest/PrintButton';

/** One sheet to take to the site: the points to read out, and lines for names and signatures. */
export default async function TalkSheet(props: { searchParams: Promise<{ p?: string; t?: string; c?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), lang = uiLang();
  const [{ data: topic }, { data: project }, crews] = await Promise.all([supabase.from('hse_topics').select('*').eq('id', sp.t ?? '').maybeSingle(), supabase.from('projects').select('job_no, name').eq('id', sp.p ?? '').maybeSingle(), loadCrews(supabase)]);
  if (!topic || !project) notFound();
  const t = topic as Topic, crew = crews.find((c) => c.project_id === sp.p && c.crew === sp.c), rows = Math.min(56, Math.max(32, crew?.people ?? 0)), half = Math.ceil(rows / 2);
  const Table = ({ from }: { from: number }) => <div className="overflow-x-auto print:overflow-visible"><table className="tbl w-full"><thead><tr><th className="w-8">#</th><th>{tx('Name and surname')}</th><th className="w-36">{tx('Signature')}</th></tr></thead><tbody>{Array.from({ length: half }, (_, i) => <tr key={i}><td className="!h-[30px] text-muted">{from + i}</td><td /><td /></tr>)}</tbody></table></div>;
  return (
    <div className="mx-auto max-w-[860px] p-4 sm:p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex gap-2 print:hidden"><Link href={`/app/site/talks?p=${sp.p}`} className="btn-ghost">← {tx('Back to the talks')}</Link><PrintButton label={tx('Print or save as PDF')} /></div>
      <p className="text-[12px] text-muted">{project.job_no} · {project.name}</p>
      <h1 className="mt-1 text-[22px] font-semibold leading-tight">{tx('Toolbox talk')}: {topicTitle(t, lang)}</h1>
      <ol className="mt-3 list-decimal space-y-1 ps-5 text-[15px]">{topicPoints(t, lang).map((p) => <li key={p}>{p}</li>)}</ol>
      <div className="mt-4 grid grid-cols-3 gap-4 text-[13px]">{[tx('Day'), sp.c ? `${tx('Crew')}: ${sp.c}` : tx('Crew'), tx('Who led it')].map((l) => <p key={l} className="border-b border-border pb-1 text-muted">{l}</p>)}</div>
      <div className="mt-4 grid grid-cols-2 gap-4"><Table from={1} /><Table from={half + 1} /></div>
      <p className="mt-4 text-[12px] text-muted">{tx('Take a photo of this sheet with the phone and add it to the record.')}</p>
    </div>
  );
}
