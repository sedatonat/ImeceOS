import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Props, SidePanel } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { noticePay, severancePay, toParams } from '@/lib/payroll';
import { loadParamsFor } from '@/lib/payroll-server';
import { EXIT_REASONS } from '@/lib/sgk';
import { savePayCard } from '../actions';
import { PayNav, tl } from '../nav';

/** Personel ücret kartı: ücret, TCKN, SGK no, meslek kodu, IBAN. Yalnız "Ücret kartı: gör" yetkisiyle açılır. */
export default async function PayCards({ searchParams }: { searchParams: { id?: string; q?: string } }) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const [canView, canManage] = await Promise.all([has('payroll.pay.view'), has('payroll.pay.manage')]);
  if (!canView) {
    return (
      <div>
        <PageHead title="Personel ücret kartı" kicker="Bordro" />
        <PayNav at="/app/payroll/employees" />
        <div className="p-6"><Empty title="Ücret bilgisini görme yetkiniz yok" text="“Ücret kartı: gör” yetkisi yalnız “Bordro” profilindedir; standart profilde yoktur." /></div>
      </div>
    );
  }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const [{ data: emps }, { data: cards }, prow] = await Promise.all([
    supabase.from('hr_employees').select('id, reg_no, first_name, last_name, title, start_date, end_date').order('last_name'),
    supabase.from('hr_employee_pay').select('*').order('valid_from', { ascending: false }),
    loadParamsFor(supabase, today),
  ]);
  const current = (id: string) => (cards ?? []).find((c) => c.employee_id === id && c.valid_from <= today) ?? (cards ?? []).find((c) => c.employee_id === id);
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (emps ?? []).filter((e) => !q || `${e.reg_no} ${e.first_name} ${e.last_name}`.toLocaleLowerCase('tr-TR').includes(q));
  const sel = (emps ?? []).find((e) => e.id === searchParams.id);
  const card = sel ? current(sel.id) : undefined;
  const P = prow ? toParams(prow) : null;
  const end = sel?.end_date ?? today;
  const sev = sel && card && P && card.wage_kind === 'gross' ? { k: severancePay({ start: sel.start_date, end, gross: Number(card.wage) }, P), i: noticePay({ start: sel.start_date, end, gross: Number(card.wage) }, P) } : null;

  return (
    <div>
      <PageHead title="Personel ücret kartı" kicker="Bordro · kişisel veri: yalnız yetkili görür" />
      <PayNav at="/app/payroll/employees" />
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex gap-2"><input name="q" defaultValue={searchParams.q} placeholder="Sicil, ad ara" className="input max-w-xs" /><button className="btn-ghost">Ara</button></form>
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Sicil</th><th>Ad soyad</th><th>İşe giriş</th><th>Çıkış</th><th className="num">Ücret</th><th>TCKN</th><th>Meslek kodu</th><th>SGK dosyası</th></tr></thead>
            <tbody>{list.map((e) => {
              const c = current(e.id);
              return (
                <tr key={e.id}>
                  <td className="code">{e.reg_no}</td>
                  <td><Link href={`/app/payroll/employees?id=${e.id}`} scroll={false} className="text-gold hover:underline">{e.first_name} {e.last_name}</Link></td>
                  <td>{fmtDate(e.start_date)}</td><td>{e.end_date ? fmtDate(e.end_date) : '—'}</td>
                  <td className="num">{c ? `${tl(c.wage)} ${c.wage_kind === 'net' ? 'net' : 'brüt'}` : <span className="text-warn">kart yok</span>}</td>
                  <td className="code">{c?.tckn ? `${c.tckn.slice(0, 3)}•••••${c.tckn.slice(8)}` : '—'}</td>
                  <td className="code">{c?.occupation_code ?? '—'}</td>
                  <td className="text-[12px]">{c && <a className="text-gold hover:underline" href={`/app/payroll/file?tur=giris&emp=${e.id}`}>İşe giriş</a>}{c && e.end_date && <> · <a className="text-gold hover:underline" href={`/app/payroll/file?tur=cikis&emp=${e.id}&neden=04`}>Çıkış</a></>}</td>
                </tr>);
            })}</tbody>
          </table>
          {!list.length && <Empty compact title="Personel yok" text="Personel kartları İnsan Kaynakları ekranında açılır." />}
        </div>
      </div>

      {sel && (
        <SidePanel title={`${sel.first_name} ${sel.last_name}`} sub="Yeni tarihli satır eklemek ücret geçmişini korur" close="/app/payroll/employees">
          <form action={savePayCard} className="grid gap-3 sm:grid-cols-2" key={sel.id}>
            <input type="hidden" name="employee_id" value={sel.id} />
            <Field label="Geçerlilik başlangıcı" required><input name="valid_from" type="date" required defaultValue={card?.valid_from ?? sel.start_date} className="input" /></Field>
            <Field label="Ücret türü"><select name="wage_kind" defaultValue={card?.wage_kind ?? 'gross'} className="input"><option value="gross">Brüt</option><option value="net">Net (bordro brüte çevirir)</option></select></Field>
            <Field label="Aylık ücret" required><input name="wage" required inputMode="decimal" defaultValue={card?.wage ?? ''} className="input" /></Field>
            <Field label="TCKN"><input name="tckn" inputMode="numeric" maxLength={11} defaultValue={card?.tckn ?? ''} className="input" disabled={!canManage} /></Field>
            <Field label="SGK sicil no"><input name="sgk_no" defaultValue={card?.sgk_no ?? ''} className="input" /></Field>
            <Field label="Meslek kodu" hint="ör. 7112.01"><input name="occupation_code" defaultValue={card?.occupation_code ?? ''} className="input" /></Field>
            <Field label="IBAN"><input name="iban" defaultValue={card?.iban ?? ''} placeholder="TR.." className="input" /></Field>
            <Field label="SGK belge türü"><input name="sgk_doc_type" defaultValue={card?.sgk_doc_type ?? '01'} maxLength={2} className="input" /></Field>
            <Field label="Not" wide><input name="note" defaultValue={card?.note ?? ''} className="input" /></Field>
            {canManage && <button className="btn-gold sm:col-span-2">Kaydet</button>}
          </form>
          <p className="mt-5 text-[14px] font-semibold">Ücret geçmişi</p>
          <ul className="mt-1 divide-y divide-border text-[13px]">{(cards ?? []).filter((c) => c.employee_id === sel.id).map((c) => (
            <li key={c.id} className="flex justify-between py-1.5"><span>{fmtDate(c.valid_from)}</span><span className="num">{tl(c.wage)} {c.wage_kind === 'net' ? 'net' : 'brüt'}</span></li>))}</ul>
          {sev && (
            <div className="mt-5">
              <Props title={`Kıdem ve ihbar (${sel.end_date ? 'çıkış tarihine' : 'bugüne'} göre)`} rows={[
                ['Hizmet süresi', `${sev.k.days} gün`],
                ['Kıdem tazminatı', sev.k.eligible ? `${tl(sev.k.gross)} brüt · net ${tl(sev.k.net)}${sev.k.capped ? ' (tavandan)' : ''}` : '1 yıldan az: hak yok'],
                ['İhbar', `${sev.i.weeks} hafta · ${tl(sev.i.gross)} brüt · net ${tl(sev.i.net)}`],
              ]} />
            </div>
          )}
          {sel.end_date && card && (
            <form action="/app/payroll/file" className="mt-5 flex flex-wrap items-end gap-2">
              <input type="hidden" name="tur" value="cikis" /><input type="hidden" name="emp" value={sel.id} />
              <Field label="İşten çıkış nedeni"><select name="neden" className="input" defaultValue="04">{EXIT_REASONS.map(([c, l]) => <option key={c} value={c}>{c} · {l}</option>)}</select></Field>
              <button className="btn-ghost">Çıkış bildirgesi indir</button>
            </form>
          )}
        </SidePanel>
      )}
    </div>
  );
}
