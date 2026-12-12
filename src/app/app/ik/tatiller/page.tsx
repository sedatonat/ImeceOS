import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { weekday } from '@/lib/holidays';
import { removeHoliday, saveHoliday, saveWorkWeek } from '../actions';

/** Resmî tatil takvimi ve çalışma haftası: izin günlerinin hesabı buna göre yapılır. */
export default async function Holidays({ searchParams }: { searchParams: { yil?: string; id?: string } }) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const thisYear = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }).slice(0, 4);
  const yil = /^\d{4}$/.test(searchParams.yil ?? '') ? searchParams.yil! : thisYear;
  const [{ data: can }, { data: rows }, { data: set }, { data: all }] = await Promise.all([
    supabase.rpc('has_perm', { p_org: org, p_key: 'hr.holidays.change' }),
    supabase.from('hr_holidays').select('*').gte('day', `${yil}-01-01`).lte('day', `${yil}-12-31`).order('day'),
    supabase.from('hr_settings').select('saturday_workday').maybeSingle(),
    supabase.from('hr_holidays').select('day'),
  ]);
  const years = Array.from(new Set([thisYear, String(Number(thisYear) + 1), ...(all ?? []).map((h) => h.day.slice(0, 4))])).sort();
  const sel = (rows ?? []).find((h) => h.id === searchParams.id);
  const unchecked = (rows ?? []).filter((h) => h.needs_check).length;
  return (
    <div>
      <PageHead title="Resmî tatil takvimi" kicker="İnsan Kaynakları">
        <Link href="/app/ik" className="btn-ghost">← Personel ve izin</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <Section title="Çalışma haftası" sub="İzin günü hesabında Pazar hiç sayılmaz; Cumartesi bu ayara göre sayılır.">
          {can ? (
            <form action={saveWorkWeek} className="flex flex-wrap items-center gap-3 text-[14px]">
              <label className="flex items-center gap-2"><input type="checkbox" name="saturday_workday" defaultChecked={set?.saturday_workday ?? true} /> Cumartesi iş günüdür</label>
              <button className="btn-ghost">Kaydet</button>
            </form>
          ) : <p className="text-[14px]">Cumartesi {set?.saturday_workday ?? true ? 'iş günü sayılır' : 'iş günü sayılmaz'}.</p>}
        </Section>

        <StatusTabs cur={yil} href={(k) => `/app/ik/tatiller?yil=${k}`} tabs={years.map((y) => ({ k: y, l: y }))} />
        {unchecked > 0 && (
          <p className="rounded-xl border border-warn/40 bg-warn/10 px-4 py-2 text-[13px] text-warn">
            {unchecked} günün tarihi hesaplanmıştır (dini bayramlar). Diyanet takvimi ve Resmî Gazete ile doğrulayıp “doğrulanmalı” işaretini kaldırın.
          </p>)}
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Tarih</th><th>Gün</th><th>Ad</th><th>Süre</th><th /></tr></thead>
            <tbody>{(rows ?? []).map((h) => (
              <tr key={h.id}>
                <td className="num">{fmtDate(h.day)}</td><td>{weekday(h.day)}</td>
                <td>{h.name}{h.needs_check && <span className="ms-2"><Pill tone="warn" dot={false}>Doğrulanmalı</Pill></span>}</td>
                <td>{h.half_day ? 'Yarım gün' : 'Tam gün'}</td>
                <td>{can && (
                  <div className="flex justify-end gap-2">
                    <Link href={`/app/ik/tatiller?yil=${yil}&id=${h.id}`} className="btn-ghost !py-1 text-[12px]">Düzenle</Link>
                    <form action={removeHoliday}><input type="hidden" name="id" value={h.id} /><button className="btn-danger !py-1 text-[12px]">Sil</button></form>
                  </div>)}</td>
              </tr>))}</tbody>
          </table>
          {!(rows ?? []).length && <Empty compact title={`${yil} için tatil girilmemiş`} />}
        </div>

        {can && (
          <Section title={sel ? 'Tatili düzenle' : 'Tatil ekle'} sub="Firma tatili ya da yeni yılın resmî tatilleri buradan girilir.">
            <form action={saveHoliday} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end" key={sel?.id ?? 'yeni'}>
              {sel && <input type="hidden" name="id" value={sel.id} />}
              <Field label="Tarih" required><DateField name="day" defaultValue={sel?.day ?? ''} required /></Field>
              <Field label="Ad" required><input name="name" defaultValue={sel?.name ?? ''} required className="input" /></Field>
              <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="half_day" defaultChecked={sel?.half_day ?? false} /> Yarım gün (arife)</label>
              <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="needs_check" defaultChecked={sel?.needs_check ?? false} /> Doğrulanmalı</label>
              <div className="flex gap-2"><button className="btn-gold">Kaydet</button>{sel && <Link href={`/app/ik/tatiller?yil=${yil}`} className="btn-ghost">Vazgeç</Link>}</div>
            </form>
          </Section>)}
      </div>
    </div>
  );
}
