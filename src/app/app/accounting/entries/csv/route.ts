import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { csvResponse } from '@/lib/csv';
import { isoOk, monthStart, todayIso } from '@/lib/accounting';
import { tx } from '@/lib/tx';

/**
 * Journal export (plain columns for Logo / Mikro and similar programs).
 * Posted entries only; each row is one entry line. Separator ";", decimal ",", date dd.mm.yyyy.
 * Row rules apply: without the "Accounting: view" permission the file is empty.
 */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const sp = req.nextUrl.searchParams;
  const from = isoOk(sp.get('bas')) ?? monthStart(), to = isoOk(sp.get('bit')) ?? todayIso();
  const rows: any[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await supabase.from('v_acc_lines')
      .select('number, entry_date, journal_text, line_no, account_code, account_name, description, debit, credit, party_code, party_name, project_id, wps_code, currency, fx_rate, amount_fc, kind, source_table')
      .gte('entry_date', from).lte('entry_date', to)
      .order('entry_date').order('number').order('line_no').range(page * 1000, page * 1000 + 999);
    if (error) return new NextResponse(error.message, { status: 400 });
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const ids = Array.from(new Set(rows.map((r) => r.project_id).filter(Boolean)));
  const { data: pr } = ids.length ? await supabase.from('projects').select('id, job_no').in('id', ids) : { data: [] as any[] };
  const job = new Map((pr ?? []).map((p: any) => [p.id, p.job_no]));
  const d = (iso: string) => iso.split('-').reverse().join('.');
  return csvResponse([
    [tx('Entry No'), tx('Date'), tx('Entry Description'), tx('Line'), tx('Account Code'), tx('Account Name'), tx('Line Description'), tx('Debit'), tx('Credit'), tx('Party Code'), tx('Party Name'),
      tx('Project'), tx('Cost Center'), tx('FX'), tx('Rate'), tx('FX Amount'), tx('Entry Type'), tx('Source')],
    ...rows.map((r) => [r.number, d(r.entry_date), r.journal_text, r.line_no, r.account_code, r.account_name, r.description,
      Number(r.debit), Number(r.credit), r.party_code, r.party_name, job.get(r.project_id) ?? '', r.wps_code, r.currency,
      r.currency === 'TRY' ? '' : Number(r.fx_rate), r.amount_fc === null ? '' : Number(r.amount_fc), r.kind, r.source_table]),
  ], `yevmiye-${from}-${to}`);
}
