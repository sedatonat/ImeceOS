import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { KIND_NAME, paperState, PKIND_NAME, PSTATE_NAME, SSTATE_NAME, stepState, type Kind } from '@/lib/completions';
import { loadPapers, loadProjects, loadSteps, loadSystems } from '@/lib/completions-server';
import { loadDocs } from '@/lib/design-server';
import { fetchAll } from '@/lib/fetch-all';
import { fmtDay } from '@/lib/format';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { METHOD_NAME, type Method } from '@/lib/welds';
import { xlsx } from '@/lib/xlsx';

/** The index of the handover file: every certificate, inspection, test, weld report, drawing and paper of a project in one list, system by system. Read with the caller's own rights. */
export async function GET(_: NextRequest, props: { params: Promise<{ project: string }> }) {
  const params = await props.params;
  const s = createClient(), today = todayIst(), project = (await loadProjects(s)).of(params.project);
  if (!project) return new NextResponse(tx('Not found'), { status: 404 });
  const of = (table: string, cols: string, more: (q: any) => any = (q) => q) => fetchAll<any>(() => more(s.from(table).select(cols).eq('project_id', project.id)));
  const [systems, certs, inspections, steps, papers, docs, joints] = await Promise.all([loadSystems(s, project.id), of('qc_certificates', 'id, system_id, kind, number, signed_on', (q) => q.eq('status', 'SIGNED')), of('qc_inspections', 'id, system_id, number, title, result, planned_at', (q) => q.in('result', ['A', 'B'])),
    loadSteps(s, project.id), loadPapers(s, project.id), loadDocs(s, [project.id]), of('qc_welds', 'id, system_id, line, number, qc_weld_tests(report_no, method, tested_on, result)')]);
  const reports = new Map<string, { system: string | null; no: string; method: Method; on: string; n: number; bad: number }>();
  for (const w of joints.data) for (const t of w.qc_weld_tests ?? []) { const k = `${w.system_id}|${t.report_no ?? ''}|${t.method}|${t.tested_on}`, r = reports.get(k) ?? { system: w.system_id, no: t.report_no ?? '—', method: t.method, on: t.tested_on, n: 0, bad: 0 }; r.n++; if (t.result === 'fail') r.bad++; reports.set(k, r); }
  type Row = (string | number | null)[];
  const day = (v?: string | null) => (v ? fmtDay(v) : ''), rows: Row[] = [[tx('System'), tx('Section'), tx('No.'), tx('Title'), tx('Status'), tx('Day')]];
  const section = (name: string, id: string | null) => {
    for (const c of certs.data.filter((x) => x.system_id === id)) rows.push([name, tx('Certificates'), c.number, KIND_NAME[c.kind as Kind], tx('Signed'), day(c.signed_on)]);
    for (const i of inspections.data.filter((x) => x.system_id === id)) rows.push([name, tx('Inspections'), i.number, i.title, i.result, day(i.planned_at)]);
    for (const x of steps.filter((x) => x.system_id === id).sort((a, b) => a.planned_on.localeCompare(b.planned_on))) rows.push([name, tx('Commissioning'), '', x.title, SSTATE_NAME[stepState(x, today)], day(x.done_on ?? x.planned_on)]);
    for (const r of [...reports.values()].filter((x) => x.system === id)) rows.push([name, tx('Weld tests'), r.no, `${METHOD_NAME[r.method]}, ${tx('{n} joints', { n: r.n })}`, r.bad ? tx('{n} failed', { n: r.bad }) : tx('Passed'), day(r.on)]);
    for (const p of papers.filter((x) => x.system_id === id)) rows.push([name, tx('Handover papers'), PKIND_NAME[p.kind], p.title, PSTATE_NAME[paperState(p)], day(p.accepted_on ?? p.received_on ?? p.needed_on)]);
  };
  for (const x of systems) section(`${x.code} ${x.name}`, x.id);
  section(tx('Whole project'), null);
  for (const d of docs.filter((x) => x.place === 'done').sort((a, b) => a.number.localeCompare(b.number))) rows.push([tx('Whole project'), tx('Drawings'), d.number, d.title, tx('Rev {r}', { r: d.site_rev ?? d.cur_rev ?? '' }), day(d.site_done ?? d.approval_done)]);
  const name = `${project.job_no}-${tx('handover-index')}.xlsx`;
  return new NextResponse(new Uint8Array(xlsx(rows, project.job_no, [34, 18, 22, 60, 26, 14])), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="handover-index.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`, 'cache-control': 'no-store' } });
}
