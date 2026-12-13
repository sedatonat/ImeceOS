import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Props, SidePanel, Stat, StatGrid, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { MISSING_DAY_REASONS, SGK_FORMAT_NOTE } from '@/lib/sgk';
import { approveRun, calcRun, deleteRun, saveLineInputs } from '../actions';
import { PayNav, RUN_ST, tl } from '../nav';

/** Bordro dökümü: kişi başı kalemler, dönem toplamları, hesapla / onayla, APHB dosyası. */
export default async function Run({ params, searchParams }: { params: { id: string }; searchParams: { kisi?: string } }) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const [canCalc, canApprove, { data: run }, { data: lines }, { data: emps }] = await Promise.all([
    has('payroll.runs.calculate'), has('payroll.runs.approve'),
    supabase.from('pr_runs').select('*, pr_params(valid_from, responsible, verified_at)').eq('id', params.id).maybeSingle(),
    supabase.from('pr_lines').select('*').eq('run_id', params.id),
    supabase.from('hr_employees').select('id, reg_no, first_name, last_name'),
  ]);
  if (!run) return <div className="p-6"><Empty title="Dönem bulunamadı ya da görme yetkiniz yok" /></div>;
  const name = (id: string) => { const e = (emps ?? []).find((x) => x.id === id); return e ? `${e.first_name} ${e.last_name}` : '—'; };
  const rows = [...(lines ?? [])].sort((a, b) => name(a.employee_id).localeCompare(name(b.employee_id), 'tr'));
  const t = (run.totals ?? {}) as Record<string, number>;
  const sel = rows.find((l) => l.id === searchParams.kisi);
  const editable = run.status !== 'approved' && canCalc;
  const p = run.pr_params as any;
  return (
    <div>
      <PageHead title={`Bordro · ${run.period}`} kicker={RUN_ST[run.status]}>
        {editable && <form action={calcRun}><input type="hidden" name="id" value={run.id} /><button className="btn-gold">{run.status === 'draft' ? 'Hesapla' : 'Yeniden hesapla'}</button></form>}
        {run.status === 'calculated' && canApprove && run.calculated_by !== user.id && <form action={approveRun}><input type="hidden" name="id" value={run.id} /><button className="btn-ghost">Onayla</button></form>}
        {run.status !== 'draft' && <a href={`/app/payroll/file?tur=aphb&run=${run.id}`} className="btn-ghost">APHB dosyası</a>}
      </PageHead>
      <PayNav at="/app/payroll" />
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
          <StatusPill s={run.status === 'calculated' ? 'pending' : run.status} label={RUN_ST[run.status]} />
          {p && <span>Parametre: {p.valid_from} · sorumlu {p.responsible}{p.verified_at ? ' · doğrulandı' : ' · doğrulanmadı'}</span>}
          {run.calculated_at && <span>Hesap: {fmtDateTime(run.calculated_at)}</span>}
          {run.approved_at && <span>Onay: {fmtDateTime(run.approved_at)}</span>}
          {run.status === 'calculated' && run.calculated_by === user.id && <span className="text-warn">Hesaplayan kişi onaylayamaz; başka bir bordro yetkilisi onaylamalı.</span>}
          {rows.length > 0 && <a href={`/app/payroll/file?tur=csv&run=${run.id}`} className="text-gold hover:underline">Döküm (CSV)</a>}
          {run.status !== 'approved' && canCalc && <form action={deleteRun}><input type="hidden" name="id" value={run.id} /><button className="text-danger hover:underline">Dönemi sil</button></form>}
        </div>
        {rows.length > 0 && (
          <StatGrid cols={5}>
            <Stat label="Toplam brüt" value={tl(t.total_gross)} sub={`${t.people ?? 0} kişi`} />
            <Stat label="Net ödenecek" value={tl(t.payout)} />
            <Stat label="Gelir + damga vergisi" value={tl((t.income_tax ?? 0) + (t.stamp_tax ?? 0))} />
            <Stat label="SGK + işsizlik (işçi + işveren)" value={tl((t.sgk_employee ?? 0) + (t.unemp_employee ?? 0) + (t.sgk_employer ?? 0) + (t.unemp_employer ?? 0))} />
            <Stat label="İşveren maliyeti" value={tl(t.employer_cost)} tone="gold" />
          </StatGrid>
        )}
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Personel</th><th className="num">Gün</th><th className="num">Brüt</th><th className="num">F. mesai</th><th className="num">Ek</th><th className="num">SGK işçi</th><th className="num">İşsizlik</th><th className="num">GV matrahı</th><th className="num">Kümülatif</th><th className="num">Gelir v.</th><th className="num">Damga</th><th className="num">Net</th><th className="num">Kesinti + avans</th><th className="num">Ödenecek</th><th className="num">İşveren maliyeti</th></tr></thead>
            <tbody>{rows.map((l) => (
              <tr key={l.id}>
                <td><Link href={`/app/payroll/${run.id}?kisi=${l.id}`} scroll={false} className="text-gold hover:underline">{name(l.employee_id)}</Link></td>
                <td className="num">{l.days}</td><td className="num">{tl(l.total_gross - l.overtime_pay - l.additions)}</td><td className="num">{tl(l.overtime_pay)}</td><td className="num">{tl(l.additions)}</td>
                <td className="num">{tl(l.sgk_employee)}</td><td className="num">{tl(l.unemp_employee)}</td><td className="num">{tl(l.tax_base)}</td><td className="num">{tl(l.cum_tax_base)}</td>
                <td className="num">{tl(l.income_tax)}</td><td className="num">{tl(l.stamp_tax)}</td><td className="num">{tl(l.net_pay)}</td>
                <td className="num">{tl(Number(l.deductions) + Number(l.advances))}</td><td className="num font-semibold">{tl(l.payout)}</td><td className="num">{tl(l.employer_cost)}</td>
              </tr>))}</tbody>
          </table>
          {!rows.length && <Empty compact title="Henüz hesaplanmadı" text="Ücret kartı olan ve bu dönemde çalışan personel için “Hesapla”ya basın." />}
        </div>
        <p className="text-[12px] text-muted">APHB: {SGK_FORMAT_NOTE}</p>
      </div>

      {sel && (
        <SidePanel title={name(sel.employee_id)} sub={`${run.period} bordro dökümü`} close={`/app/payroll/${run.id}`}>
          <Props rows={[
            ['Prim günü', `${sel.days}${sel.missing_days_reason ? ` · eksik gün nedeni ${sel.missing_days_reason}` : ''}`],
            ['Kart ücreti', `${tl((sel.detail as any)?.wage)} (${(sel.detail as any)?.wage_kind === 'net' ? 'net' : 'brüt'})`],
            ['Toplam brüt', tl(sel.total_gross)], ['SGK matrahı', tl(sel.sgk_base)],
            ['SGK işçi (%14) / işsizlik (%1)', `${tl(sel.sgk_employee)} / ${tl(sel.unemp_employee)}`],
            ['GV matrahı / kümülatif', `${tl(sel.tax_base)} / ${tl(sel.cum_tax_base)}`],
            ['Gelir vergisi (hesaplanan − asgari ücret istisnası)', `${tl((sel.detail as any)?.income_tax_calc)} − ${tl(sel.income_tax_exempt)} = ${tl(sel.income_tax)}`],
            ['Damga vergisi (hesaplanan − istisna)', `${tl((sel.detail as any)?.stamp_calc)} − ${tl(sel.stamp_exempt)} = ${tl(sel.stamp_tax)}`],
            ['Net ücret', tl(sel.net_pay)], ['Kesinti / avans', `${tl(sel.deductions)} / ${tl(sel.advances)}`], ['Ödenecek', tl(sel.payout)],
            ['İşveren SGK / işsizlik', `${tl(sel.sgk_employer)} / ${tl(sel.unemp_employer)}`], ['İşveren maliyeti', tl(sel.employer_cost)],
          ]} />
          {editable && (
            <form action={saveLineInputs} className="mt-4 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="id" value={sel.id} /><input type="hidden" name="run_id" value={run.id} />
              <Field label="Fazla mesai (saat)"><input name="overtime_hours" defaultValue={sel.overtime_hours} inputMode="decimal" className="input" /></Field>
              <Field label="Ek ödeme (prim, ikramiye)"><input name="additions" defaultValue={sel.additions} inputMode="decimal" className="input" /></Field>
              <Field label="Kesinti (icra, sendika…)"><input name="deductions" defaultValue={sel.deductions} inputMode="decimal" className="input" /></Field>
              <Field label="Avans"><input name="advances" defaultValue={sel.advances} inputMode="decimal" className="input" /></Field>
              <Field label="Prim günü (boş = otomatik)"><input name="days" defaultValue={(sel.detail as any)?.days_manual ? sel.days : ''} inputMode="numeric" className="input" /></Field>
              <Field label="Eksik gün nedeni"><select name="missing_days_reason" defaultValue={sel.missing_days_reason ?? ''} className="input"><option value="">—</option>{MISSING_DAY_REASONS.map(([c, l]) => <option key={c} value={c}>{c} · {l}</option>)}</select></Field>
              <button className="btn-gold sm:col-span-2">Kaydet ve yeniden hesapla</button>
            </form>
          )}
        </SidePanel>
      )}
    </div>
  );
}
