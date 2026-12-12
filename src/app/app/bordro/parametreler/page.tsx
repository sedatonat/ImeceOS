import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Field, Pill, Props, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { grossToNet, netToGross, noticePay, pickParams, severancePay, toParams } from '@/lib/payroll';
import { saveEmployer, saveParams } from '../actions';
import { PayNav, tl } from '../nav';

const pct = (v: unknown, d = 2) => Number((Number(v) * 100).toFixed(d));

type SP = { tarih?: string; duzenle?: string; tutar?: string; yon?: string; ay?: string; giris?: string; cikis?: string };

/** Tarihli bordro parametreleri, işveren bilgisi ve hesap makinesi (brüt↔net, kıdem, ihbar). */
export default async function Params({ searchParams }: { searchParams: SP }) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const [canManage, { data: rows }, { data: employer }] = await Promise.all([
    has('payroll.params.manage'),
    supabase.from('pr_params').select('*').order('valid_from', { ascending: false }),
    supabase.from('pr_settings').select('*').maybeSingle(),
  ]);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const onDate = searchParams.tarih ?? today;
  const cur = pickParams((rows ?? []) as any[], onDate);
  const edit = searchParams.duzenle ? (rows ?? []).find((r) => r.id === searchParams.duzenle) : undefined;
  const brs = (edit?.tax_brackets ?? cur?.tax_brackets ?? []) as { upto: number | null; rate: number }[];

  // Hesap makinesi (GET formu)
  const P = cur ? toParams(cur) : null;
  const amount = Number((searchParams.tutar ?? '').replace(/\./g, '').replace(',', '.'));
  const month = Number(searchParams.ay ?? today.slice(5, 7));
  const calc = P && amount > 0 ? (searchParams.yon === 'net' ? netToGross(amount, { month }, P) : grossToNet({ gross: amount, month }, P)) : null;
  const sev = P && amount > 0 && searchParams.giris && searchParams.cikis ? { k: severancePay({ start: searchParams.giris, end: searchParams.cikis, gross: calc?.gross ?? amount }, P), i: noticePay({ start: searchParams.giris, end: searchParams.cikis, gross: calc?.gross ?? amount }, P) } : null;

  return (
    <div>
      <PageHead title="Bordro parametreleri" kicker="Tarihli · sorumlusu belli · ekrandan değişir" />
      <PayNav at="/app/bordro/parametreler" />
      <div className="space-y-4 p-4 sm:p-6">
        <p className="rounded-lg border border-warn px-3 py-2 text-[13px] text-warn">Hazır satırlar <b>örnektir</b>. Bordro sorumlusu değerleri Resmî Gazete, GİB ve SGK duyurularından doğrulamalı ve kuruluşu için “Kopyala ve düzenle” ile kendi satırını kaydetmelidir.</p>
        <Section title="Parametre satırları" pad={false}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Geçerlilik</th><th>Kaynak</th><th className="num">Asgari ücret</th><th className="num">SGK taban / tavan</th><th className="num">SGK işçi / işsizlik</th><th className="num">İşveren SGK − teşvik / işsizlik</th><th>GV dilimleri</th><th className="num">Kıdem tavanı</th><th>Sorumlu</th><th /></tr></thead>
              <tbody>{(rows ?? []).map((r) => (
                <tr key={r.id} className={cur?.id === r.id ? 'bg-surface-2' : ''}>
                  <td>{fmtDate(r.valid_from)}</td>
                  <td>{r.org_id ? <Pill tone="ok">Kuruluşun</Pill> : <Pill tone="warn">Örnek</Pill>}</td>
                  <td className="num">{tl(r.min_wage_gross)}</td>
                  <td className="num">{tl(r.sgk_floor)} / {tl(r.sgk_ceiling)}</td>
                  <td className="num">%{pct(r.sgk_employee_rate)} / %{pct(r.unemp_employee_rate)}</td>
                  <td className="num">%{pct(r.sgk_employer_rate)} − {pct(r.employer_incentive_rate)} / %{pct(r.unemp_employer_rate)}</td>
                  <td className="text-[12px]">{(r.tax_brackets as any[]).map((b) => `${b.upto ? tl(b.upto) : 'üstü'} %${pct(b.rate, 0)}`).join(' · ')}</td>
                  <td className="num">{tl(r.severance_ceiling)}</td>
                  <td className="text-[12px]">{r.responsible ?? '—'}{r.verified_at ? ' · doğrulandı' : ''}</td>
                  <td>{canManage && <Link href={`/app/bordro/parametreler?duzenle=${r.id}`} className="text-gold hover:underline text-[12px]">{r.org_id ? 'Düzenle' : 'Kopyala ve düzenle'}</Link>}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </Section>

        {canManage && (
          <Section title={edit ? `Parametre · ${edit.org_id ? 'düzenle' : 'kuruluş için kopya'}` : 'Yeni tarihli parametre'} sub="Damga vergisi binde; oranlar yüzde. Son dilimin üst sınırı boş bırakılır.">
            <form action={saveParams} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4" key={edit?.id ?? 'yeni'}>
              <Field label="Geçerlilik başlangıcı" required><input name="valid_from" type="date" required defaultValue={edit?.valid_from ?? ''} className="input" /></Field>
              <Field label="Asgari ücret (brüt)" required><input name="min_wage_gross" inputMode="decimal" defaultValue={edit?.min_wage_gross ?? ''} className="input" /></Field>
              <Field label="SGK tabanı"><input name="sgk_floor" inputMode="decimal" defaultValue={edit?.sgk_floor ?? ''} className="input" /></Field>
              <Field label="SGK tavanı"><input name="sgk_ceiling" inputMode="decimal" defaultValue={edit?.sgk_ceiling ?? ''} className="input" /></Field>
              <Field label="SGK işçi %"><input name="sgk_employee_rate" inputMode="decimal" defaultValue={edit ? pct(edit.sgk_employee_rate) : 14} className="input" /></Field>
              <Field label="İşsizlik işçi %"><input name="unemp_employee_rate" inputMode="decimal" defaultValue={edit ? pct(edit.unemp_employee_rate) : 1} className="input" /></Field>
              <Field label="SGK işveren %"><input name="sgk_employer_rate" inputMode="decimal" defaultValue={edit ? pct(edit.sgk_employer_rate) : 20.75} className="input" /></Field>
              <Field label="Hazine teşviki (puan)"><input name="employer_incentive_rate" inputMode="decimal" defaultValue={edit ? pct(edit.employer_incentive_rate) : 5} className="input" /></Field>
              <Field label="İşsizlik işveren %"><input name="unemp_employer_rate" inputMode="decimal" defaultValue={edit ? pct(edit.unemp_employer_rate) : 2} className="input" /></Field>
              <Field label="Damga vergisi (binde)"><input name="stamp_rate" inputMode="decimal" defaultValue={edit ? Number((Number(edit.stamp_rate) * 1000).toFixed(3)) : 7.59} className="input" /></Field>
              <Field label="Kıdem tazminatı tavanı"><input name="severance_ceiling" inputMode="decimal" defaultValue={edit?.severance_ceiling ?? ''} className="input" /></Field>
              <Field label="Asgari ücret istisnası"><span className="flex gap-4 py-2 text-[13px]"><label><input type="checkbox" name="mw_tax_exempt" defaultChecked={edit?.mw_tax_exempt ?? true} /> GV</label><label><input type="checkbox" name="mw_stamp_exempt" defaultChecked={edit?.mw_stamp_exempt ?? true} /> Damga</label></span></Field>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Field key={i} label={`${i + 1}. dilim: üst sınır / %`}>
                  <span className="flex gap-2"><input name={`br_upto_${i}`} inputMode="decimal" defaultValue={brs[i]?.upto ?? ''} placeholder={i === brs.length - 1 ? 'boş' : ''} className="input" /><input name={`br_rate_${i}`} inputMode="decimal" defaultValue={brs[i] ? pct(brs[i].rate, 0) : ''} className="input !w-20" /></span>
                </Field>))}
              <Field label="Sorumlu kişi" required><input name="responsible" required defaultValue={edit?.org_id ? edit.responsible ?? '' : ''} className="input" /></Field>
              <Field label="Doğrulama"><label className="flex items-center gap-2 py-2 text-[13px]"><input type="checkbox" name="verified" defaultChecked={!!edit?.verified_at && !!edit.org_id} /> Resmî kaynaktan doğruladım</label></Field>
              <Field label="Not / kaynak" wide><input name="note" defaultValue={edit?.note ?? ''} className="input" /></Field>
              <button className="btn-gold sm:col-span-3 lg:col-span-4">Kaydet</button>
            </form>
          </Section>
        )}

        <Section title="İşveren bilgisi" sub="SGK dosyaları ve fazla mesai için">
          <form action={saveEmployer} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Field label="İşveren unvanı"><input name="employer_name" defaultValue={employer?.employer_name ?? ''} className="input" disabled={!canManage} /></Field>
            <Field label="SGK işyeri sicil no" hint="20–30 hane"><input name="sgk_workplace_no" defaultValue={employer?.sgk_workplace_no ?? ''} inputMode="numeric" className="input" disabled={!canManage} /></Field>
            <Field label="Vergi no"><input name="tax_no" defaultValue={employer?.tax_no ?? ''} inputMode="numeric" className="input" disabled={!canManage} /></Field>
            <Field label="Aylık çalışma saati"><input name="monthly_hours" defaultValue={employer?.monthly_hours ?? 225} inputMode="decimal" className="input" disabled={!canManage} /></Field>
            <Field label="Fazla mesai çarpanı"><input name="overtime_factor" defaultValue={employer?.overtime_factor ?? 1.5} inputMode="decimal" className="input" disabled={!canManage} /></Field>
            {canManage && <button className="btn-ghost sm:col-span-3 lg:col-span-5">Kaydet</button>}
          </form>
        </Section>

        <Section title="Hesap makinesi" sub={cur ? `${fmtDate(cur.valid_from)} parametresiyle (${cur.org_id ? 'kuruluşun' : 'örnek'})` : 'Bu tarih için parametre yok'}>
          <form className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:items-end">
            <Field label="Tutar"><input name="tutar" defaultValue={searchParams.tutar ?? ''} inputMode="decimal" className="input" /></Field>
            <Field label="Yön"><select name="yon" defaultValue={searchParams.yon ?? 'brut'} className="input"><option value="brut">Brütten nete</option><option value="net">Netten brüte</option></select></Field>
            <Field label="Ay"><input name="ay" defaultValue={month} inputMode="numeric" className="input" /></Field>
            <Field label="Tarih (parametre)"><input name="tarih" type="date" defaultValue={onDate} className="input" /></Field>
            <Field label="İşe giriş (kıdem/ihbar)"><input name="giris" type="date" defaultValue={searchParams.giris ?? ''} className="input" /></Field>
            <Field label="Çıkış"><input name="cikis" type="date" defaultValue={searchParams.cikis ?? ''} className="input" /></Field>
            <button className="btn-ghost">Hesapla</button>
          </form>
          {calc && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <Props title="Aylık ücret" rows={[
                ['Brüt', tl(calc.total_gross)], ['SGK işçi / işsizlik', `${tl(calc.sgk_employee)} / ${tl(calc.unemp_employee)}`],
                ['Gelir vergisi (istisna sonrası)', `${tl(calc.income_tax)} (istisna ${tl(calc.income_tax_exempt)})`], ['Damga vergisi', `${tl(calc.stamp_tax)} (istisna ${tl(calc.stamp_exempt)})`],
                ['Net', tl(calc.net_pay)], ['İşveren SGK / işsizlik', `${tl(calc.sgk_employer)} / ${tl(calc.unemp_employer)}`], ['İşveren maliyeti', tl(calc.employer_cost)],
              ]} />
              {sev && <Props title="Kıdem ve ihbar" rows={[
                ['Hizmet süresi', `${sev.k.days} gün`], ['Kıdem tazminatı', sev.k.eligible ? `${tl(sev.k.gross)} brüt · damga ${tl(sev.k.stamp_tax)} · net ${tl(sev.k.net)}${sev.k.capped ? ' (tavandan)' : ''}` : '1 yıldan az: hak yok'],
                ['İhbar süresi', `${sev.i.weeks} hafta`], ['İhbar tazminatı', `${tl(sev.i.gross)} brüt · GV ${tl(sev.i.income_tax)} · damga ${tl(sev.i.stamp_tax)} · net ${tl(sev.i.net)}`],
              ]} />}
            </div>
          )}
          <p className="mt-3 text-[12px] text-muted">Kıdemde ücrete düzenli yan ödemeler (yemek, yol, ikramiye) eklenmelidir; ihbar vergisi yıl içi kümülatif matrah sıfır varsayılarak hesaplanır.</p>
        </Section>
      </div>
    </div>
  );
}
