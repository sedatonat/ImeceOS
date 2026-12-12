import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, SidePanel, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { LEAVE_KIND as KIND, LEAVE_STATUS as ST, LEGAL_NOTE, type Balance } from '@/lib/leave';
import { addCertificate, askLeave, cancelLeave, completeExit, decideLeave, removeCertificate, saveEmployee, savePrivate } from './actions';
import LeaveForm from './LeaveForm';

const d1 = (n: unknown) => fmtNum(Number(n ?? 0), 1);
type Holding = { source: string; id: string; code: string; name: string; since: string };
type Account = { user_id: string; name: string };
type Private = { birth_date?: string | null; address?: string | null; emergency_contact?: string | null };

export default async function HR({ searchParams }: { searchParams: { id?: string; q?: string; durum?: string; kisisel?: string } }) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const soon = new Date(Date.parse(today) + 30 * 864e5).toISOString().slice(0, 10);
  const until = `${Number(today.slice(0, 4)) + 1}-12-31`;
  const [canAdd, canChange, canDecide, canOffboard, canHolidays, { data: emps }, { data: leaves }, { data: units }, { data: bal }, { data: certs }, { data: hols }, { data: set }] = await Promise.all([
    has('hr.employees.create'), has('hr.employees.change'), has('hr.leaves.decide'), has('hr.employees.offboard'), has('hr.holidays.change'),
    supabase.from('hr_employees').select('*').order('last_name'),
    supabase.from('hr_leaves').select('*').order('start_date', { ascending: false }).limit(300),
    supabase.from('org_units').select('id, name').eq('org_id', org).order('name'),
    supabase.from('hr_leave_balance').select('*'),
    supabase.from('hr_certificates').select('*').order('expires_on', { nullsFirst: false }),
    supabase.from('hr_holidays').select('day, name, half_day').gte('day', `${today.slice(0, 4)}-01-01`).lte('day', until).order('day'),
    supabase.from('hr_settings').select('saturday_workday').maybeSingle(),
  ]);
  const balance = (id: string) => ((bal ?? []) as Balance[]).find((b) => b.employee_id === id);
  const expiring = (certs ?? []).filter((c) => c.expires_on && c.expires_on <= soon);
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (emps ?? []).filter((e) => !q || `${e.reg_no} ${e.first_name} ${e.last_name} ${e.title ?? ''}`.toLocaleLowerCase('tr-TR').includes(q));
  const who = (id: string) => { const e = (emps ?? []).find((x) => x.id === id); return e ? `${e.first_name} ${e.last_name}` : '—'; };
  const durum = searchParams.durum ?? 'pending';
  const shown = (leaves ?? []).filter((l) => durum === 'hepsi' || l.status === durum);
  const me = (emps ?? []).find((e) => e.user_id === user.id);
  const active = (e: any) => !e.exit_completed_at && (!e.end_date || e.end_date >= today);
  const askFor = (canChange ? (emps ?? []).filter(active) : me && active(me) ? [me] : [])
    .map((e) => { const x = balance(e.id); return { id: e.id as string, name: `${e.first_name} ${e.last_name}`, remaining: x ? Number(x.remaining) : null }; });
  const sel = searchParams.id === 'yeni' ? {} as any : (emps ?? []).find((e) => e.id === searchParams.id);
  const selIsMe = !!sel?.id && sel.user_id === user.id;

  // Kart açıldığında: zimmetler ve hesap seçenekleri. Kişisel bölüm yalnız istenince açılır; okuma kayda düşer.
  let holdings: Holding[] = [], accounts: Account[] = [], priv: Private | null = null, looks: { actor: string; at: string }[] = [];
  if (sel?.id) {
    const [h, a, p, l] = await Promise.all([
      supabase.rpc('hr_employee_holdings', { p_employee: sel.id }),
      canChange ? supabase.rpc('hr_account_choices') : Promise.resolve({ data: [] }),
      searchParams.kisisel === '1' || selIsMe ? supabase.rpc('hr_open_private', { p_employee: sel.id }) : Promise.resolve({ data: null, error: null }),
      selIsMe ? supabase.from('core_pii_access_log').select('actor, at').eq('subject_id', sel.id).order('at', { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
    ]);
    holdings = (h.data ?? []) as Holding[];
    accounts = (a.data ?? []) as Account[];
    priv = p.data && !('error' in p && p.error) ? (((p.data as Private[])[0]) ?? {}) : null;
    looks = (l.data ?? []) as { actor: string; at: string }[];
  }
  const lookers = looks.length ? (await supabase.from('profiles').select('id, first_name, last_name, email').in('id', Array.from(new Set(looks.map((l) => l.actor))))).data ?? [] : [];
  const lookerName = (id: string) => { const p = lookers.find((x) => x.id === id); return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email : '—'; };
  const b = sel?.id ? balance(sel.id) : undefined;
  const linked = sel?.user_id ? accounts.find((a) => a.user_id === sel.user_id) : undefined;

  return (
    <div>
      <PageHead title="Personel ve izin" kicker="İnsan Kaynakları">
        {canAdd && <Link href="/app/ik?id=yeni" scroll={false} className="btn-gold">Personel ekle</Link>}
        <Link href="/app/ik/tatiller" className="btn-ghost">{canHolidays ? 'Tatil takvimi' : 'Resmî tatiller'}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <Section title="Personel" sub="Yetkisi olmayan yalnız kendi kartını görür" pad={false}>
          <form className="flex gap-2 p-3"><input name="q" defaultValue={searchParams.q} placeholder="Sicil, ad, görev ara" className="input max-w-xs" /><button className="btn-ghost">Ara</button></form>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Sicil</th><th>Ad soyad</th><th>Görev</th><th>Birim</th><th>İşe giriş</th><th className="num">Kalan yıllık izin</th></tr></thead>
              <tbody>{list.map((e) => { const x = balance(e.id); return (
                <tr key={e.id}>
                  <td className="code">{e.reg_no}</td>
                  <td><Link href={`/app/ik?id=${e.id}`} scroll={false} className="text-gold hover:underline">{e.first_name} {e.last_name}</Link>{e.exit_completed_at && <span className="ms-2"><Pill tone="muted" dot={false}>Ayrıldı</Pill></span>}</td>
                  <td>{e.title ?? '—'}</td>
                  <td>{(units ?? []).find((u) => u.id === e.unit_id)?.name ?? '—'}</td>
                  <td>{fmtDate(e.start_date)}</td>
                  <td className={`num ${x && Number(x.remaining) < 0 ? 'text-danger' : ''}`}>{x ? `${d1(x.remaining)} gün` : '—'}</td>
                </tr>); })}</tbody>
            </table>
          </div>
          {!list.length && <Empty compact title="Görebileceğiniz personel kartı yok" text="Kartları görmek için kuruluş yöneticisi size “İnsan kaynakları” profilini vermeli." />}
        </Section>

        {!!expiring.length && (
          <Section title="Süresi dolan ve 30 gün içinde dolacak belgeler" pad={false}>
            <ul className="divide-y divide-border">{expiring.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]">
                <Link href={`/app/ik?id=${c.employee_id}`} scroll={false} className="text-gold hover:underline">{who(c.employee_id)}</Link>
                <span className="flex-1">{c.name}</span>
                <span className={`num ${c.expires_on < today ? 'text-danger' : 'text-muted'}`}>{c.expires_on < today ? 'Süresi doldu · ' : ''}{fmtDate(c.expires_on)}</span>
              </li>))}</ul>
          </Section>)}

        <Section title="İzin talebi" sub={LEGAL_NOTE}>
          {askFor.length
            ? <LeaveForm action={askLeave} people={askFor} mine={me?.id} holidays={(hols ?? []) as { day: string; name: string; half_day: boolean }[]} saturdayWorkday={set?.saturday_workday ?? true} />
            : <Empty compact title="İzin isteyebileceğiniz bir personel kartı yok" text={me ? 'Personel kartınızda işten ayrılış tarihi geçmiş; izin talebi açılamaz.' : 'Hesabınız bir personel kartına bağlı değil. İnsan kaynaklarından kartınızı hesabınıza bağlamasını isteyin; sonra buradan izin isteyip kalan gününüzü görürsünüz.'} />}
        </Section>

        <StatusTabs cur={durum} href={(k) => `/app/ik?durum=${k}`} tabs={[{ k: 'pending', l: 'Bekleyen', n: (leaves ?? []).filter((l) => l.status === 'pending').length, tone: 'warn' }, { k: 'approved', l: 'Onaylanan', tone: 'ok' }, { k: 'rejected', l: 'Reddedilen', tone: 'danger' }, { k: 'cancelled', l: 'İptal' }, { k: 'hepsi', l: 'Hepsi' }]} />
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Personel</th><th>Tür</th><th>Tarih</th><th className="num">İş günü</th><th>Not</th><th>Durum</th><th /></tr></thead>
            <tbody>{shown.map((l) => (
              <tr key={l.id}>
                <td>{who(l.employee_id)}</td><td>{KIND[l.kind]}</td><td>{fmtDate(l.start_date)} – {fmtDate(l.end_date)}</td><td className="num">{d1(l.days)}</td>
                <td className="max-w-[220px] truncate text-muted" title={l.note ?? ''}>{l.note ?? ''}</td>
                <td><StatusPill s={l.status} label={ST[l.status]} /></td>
                <td>
                  {canDecide && l.status === 'pending' && l.employee_id !== me?.id && (
                    <form action={decideLeave} className="flex justify-end gap-2"><input type="hidden" name="id" value={l.id} />
                      <button name="status" value="approved" className="btn-ghost !py-1 text-[12px]">Onayla</button>
                      <button name="status" value="rejected" className="btn-danger !py-1 text-[12px]">Reddet</button></form>)}
                  {l.status === 'pending' && l.employee_id === me?.id && (
                    <form action={cancelLeave} className="flex justify-end"><input type="hidden" name="id" value={l.id} />
                      <button className="btn-ghost !py-1 text-[12px]">İptal et</button></form>)}
                </td>
              </tr>))}</tbody>
          </table>
          {!shown.length && <Empty compact title="İzin kaydı yok" />}
        </div>
      </div>

      {sel && (
        <SidePanel title={sel.id ? `${sel.first_name} ${sel.last_name}` : 'Yeni personel'} close="/app/ik">
          {b && (
            <div className="mb-4 grid grid-cols-3 gap-2 text-center text-[12px]">
              <div className="rounded-lg bg-surface-2 p-2"><p className="text-muted">Hak edilen (toplam)</p><p className="num text-[16px] font-semibold">{d1(b.earned)}</p></div>
              <div className="rounded-lg bg-surface-2 p-2"><p className="text-muted">Kullanılan</p><p className="num text-[16px] font-semibold">{d1(b.used)}</p></div>
              <div className="rounded-lg bg-surface-2 p-2"><p className="text-muted">Kalan</p><p className={`num text-[16px] font-semibold ${Number(b.remaining) < 0 ? 'text-danger' : ''}`}>{d1(b.remaining)}</p></div>
              <p className="col-span-3 text-start text-muted">Kıdem {b.service_years} yıl · bekleyen talep {d1(b.pending)} gün · {fmtDate(b.next_accrual_on)} tarihinde {b.next_accrual_days} gün eklenecek. Kullanılmayan gün devreder.</p>
            </div>)}
          <form action={saveEmployee} className="grid gap-3 sm:grid-cols-2" key={sel.id ?? 'yeni'}>
            {sel.id && <input type="hidden" name="id" value={sel.id} />}
            <Field label="Sicil no" required><input name="reg_no" defaultValue={sel.reg_no} required className="input" /></Field>
            <Field label="Görev"><input name="title" defaultValue={sel.title ?? ''} className="input" /></Field>
            <Field label="Ad" required><input name="first_name" defaultValue={sel.first_name} required className="input" /></Field>
            <Field label="Soyad" required><input name="last_name" defaultValue={sel.last_name} required className="input" /></Field>
            <Field label="İş e-postası"><input name="email" type="email" defaultValue={sel.email ?? ''} className="input" /></Field>
            <Field label="İş telefonu"><input name="phone" defaultValue={sel.phone ?? ''} className="input" /></Field>
            <Field label="İşe giriş" required><DateField name="start_date" defaultValue={sel.start_date ?? ''} required /></Field>
            <Field label="İşten ayrılış"><DateField name="end_date" defaultValue={sel.end_date ?? ''} /></Field>
            <Field label="Sözleşmeyle yıllık izin (gün)" hint="Yasal hak sistemce hesaplanır; sözleşme daha fazlasını veriyorsa yazın."><input name="annual_leave_days" inputMode="decimal" defaultValue={sel.annual_leave_days ?? 14} className="input" /></Field>
            <Field label="Birim"><select name="unit_id" defaultValue={sel.unit_id ?? ''} className="input"><option value="">— Birimsiz —</option>{(units ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
            {canChange && (
              <Field label="Kullanıcı hesabı" wide hint="Kişi izin isteyebilsin ve kendi kartını görebilsin diye.">
                <select name="user_id" defaultValue={sel.user_id ?? ''} className="input"><option value="">— Bağlı değil —</option>
                  {sel.user_id && !linked && <option value={sel.user_id}>(bağlı hesap)</option>}
                  {accounts.map((a) => <option key={a.user_id} value={a.user_id}>{a.name}</option>)}</select>
              </Field>)}
            <Field label="Not" wide><textarea name="note" defaultValue={sel.note ?? ''} rows={3} className="input" /></Field>
            {(sel.id ? canChange : canAdd) && <button className="btn-gold sm:col-span-2">Kaydet</button>}
          </form>

          {sel.id && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-[14px] font-semibold">Kişisel bilgiler</p>
              {priv ? (
                <form action={savePrivate} className="mt-2 grid gap-3 sm:grid-cols-2" key={`p-${sel.id}`}>
                  <input type="hidden" name="employee_id" value={sel.id} />
                  <Field label="Doğum tarihi" hint="İzin hakkında 18 yaş altı ve 50 yaş üstü kuralı için."><DateField name="birth_date" defaultValue={priv.birth_date ?? ''} disabled={!canChange} /></Field>
                  <Field label="Acil durumda aranacak kişi"><input name="emergency_contact" defaultValue={priv.emergency_contact ?? ''} className="input" disabled={!canChange} /></Field>
                  <Field label="Adres" wide><textarea name="address" defaultValue={priv.address ?? ''} rows={2} className="input" disabled={!canChange} /></Field>
                  {canChange && <button className="btn-ghost sm:col-span-2">Kişisel bilgileri kaydet</button>}
                </form>
              ) : (
                <div className="mt-1 text-[13px] text-muted">
                  <p>Doğum tarihi, adres ve yakını bilgisi kapalıdır. Açtığınızda adınız ve saat okuma kaydına yazılır; kişi de bu kaydı görür.</p>
                  <Link href={`/app/ik?id=${sel.id}&kisisel=1`} scroll={false} className="btn-ghost mt-2 inline-block">Kişisel bilgileri göster</Link>
                </div>)}
              {selIsMe && (
                <div className="mt-3 text-[12px]">
                  <p className="font-medium">Kişisel bilgilerinize bakanlar</p>
                  {looks.length ? <ul className="mt-1 text-muted">{looks.map((l, i) => <li key={i}>{lookerName(l.actor)} · {fmtDateTime(l.at)}</li>)}</ul> : <p className="text-muted">Henüz kimse açmadı.</p>}
                </div>)}
            </div>)}

          {sel.id && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-[14px] font-semibold">Üzerindeki zimmetler</p>
              {holdings.length ? (
                <ul className="mt-1 divide-y divide-border text-[13px]">{holdings.map((h) => (
                  <li key={h.source + h.id} className="flex items-center gap-3 py-2">
                    <Pill tone="muted" dot={false}>{h.source === 'it' ? 'BT' : 'Alet'}</Pill>
                    <span className="code">{h.code}</span><span className="flex-1">{h.name}</span><span className="text-muted">{fmtDate(h.since)}</span>
                  </li>))}</ul>
              ) : <p className="mt-1 text-[13px] text-muted">Üzerinde zimmetli BT varlığı ya da alet yok.</p>}
            </div>)}

          {sel.id && (sel.end_date || sel.exit_completed_at) && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-[14px] font-semibold">İşten çıkış</p>
              {sel.exit_completed_at ? (
                <p className="mt-1 text-[13px] text-ok">Çıkış {fmtDateTime(sel.exit_completed_at)} tarihinde tamamlandı.</p>
              ) : (
                <>
                  <ul className="mt-2 space-y-1 text-[13px]">
                    <li className={sel.end_date <= today ? 'text-ok' : 'text-warn'}>{sel.end_date <= today ? '✓' : '○'} Ayrılış tarihi: {fmtDate(sel.end_date)}{sel.end_date > today ? ' (henüz gelmedi)' : ''}</li>
                    <li className={holdings.length ? 'text-warn' : 'text-ok'}>{holdings.length ? `○ ${holdings.length} zimmet iade alınmalı (BT varlıkları ve alet zimmeti ekranından)` : '✓ Zimmetler iade alındı'}</li>
                    <li className="text-muted">{sel.user_id ? '○ Kullanıcı hesabı “Çıkışı tamamla” ile bu kuruluşta askıya alınır' : '— Bağlı kullanıcı hesabı yok'}</li>
                  </ul>
                  {canOffboard && (
                    <form action={completeExit} className="mt-3"><input type="hidden" name="employee_id" value={sel.id} />
                      <button className="btn-danger" disabled={sel.end_date > today || holdings.length > 0}>Çıkışı tamamla</button></form>)}
                </>)}
            </div>)}

          {sel.id && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-[14px] font-semibold">Belgeler ve sertifikalar</p>
              <ul className="mt-1 divide-y divide-border text-[13px]">{(certs ?? []).filter((c) => c.employee_id === sel.id).map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <span className="flex-1">{c.name}</span>
                  <span className={`num ${c.expires_on && c.expires_on < today ? 'text-danger' : 'text-muted'}`}>{c.expires_on ? `${fmtDate(c.expires_on)} tarihine kadar` : 'Süresiz'}</span>
                  {canChange && <form action={removeCertificate}><input type="hidden" name="id" value={c.id} /><button className="text-danger" aria-label="Belgeyi sil">×</button></form>}
                </li>))}</ul>
              {canChange && (
                <form action={addCertificate} className="mt-2 grid gap-3 sm:grid-cols-2" key={`c-${sel.id}`}>
                  <input type="hidden" name="employee_id" value={sel.id} />
                  <Field label="Belge adı" wide required><input name="name" required placeholder="ör. Yüksekte çalışma eğitimi" className="input" /></Field>
                  <Field label="Veriliş tarihi"><DateField name="issued_on" /></Field>
                  <Field label="Geçerlilik sonu"><DateField name="expires_on" /></Field>
                  <button className="btn-ghost sm:col-span-2">+ Belge ekle</button>
                </form>)}
            </div>)}
        </SidePanel>)}
    </div>
  );
}
