import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, SidePanel, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { addCertificate, askLeave, decideLeave, removeCertificate, saveEmployee } from './actions';

const KIND: Record<string, string> = { annual: 'Yıllık', sick: 'Hastalık', unpaid: 'Ücretsiz', excuse: 'Mazeret', other: 'Diğer' };
const ST: Record<string, string> = { pending: 'Bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi', cancelled: 'İptal' };

export default async function HR({ searchParams }: { searchParams: { id?: string; q?: string; durum?: string } }) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const soon = new Date(Date.parse(today) + 30 * 864e5).toISOString().slice(0, 10);
  const year = today.slice(0, 4);
  const [canAdd, canChange, canDecide, { data: emps }, { data: leaves }, { data: units }, { data: taken }, { data: certs }] = await Promise.all([
    has('hr.employees.create'), has('hr.employees.change'), has('hr.leaves.decide'),
    supabase.from('hr_employees').select('*').order('last_name'),
    supabase.from('hr_leaves').select('*').order('start_date', { ascending: false }).limit(300),
    supabase.from('org_units').select('id, name').eq('org_id', org).order('name'),
    supabase.from('hr_leaves').select('employee_id, days').eq('kind', 'annual').eq('status', 'approved').gte('start_date', `${year}-01-01`).lte('start_date', `${year}-12-31`),
    supabase.from('hr_certificates').select('*').order('expires_on', { nullsFirst: false }),
  ]);
  const left = (e: any) => Number(e.annual_leave_days) - (taken ?? []).filter((t) => t.employee_id === e.id).reduce((a, t) => a + Number(t.days), 0);
  const expiring = (certs ?? []).filter((c) => c.expires_on && c.expires_on <= soon);
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (emps ?? []).filter((e) => !q || `${e.reg_no} ${e.first_name} ${e.last_name} ${e.title ?? ''}`.toLocaleLowerCase('tr-TR').includes(q));
  const who = (id: string) => { const e = (emps ?? []).find((x) => x.id === id); return e ? `${e.first_name} ${e.last_name}` : '—'; };
  const durum = searchParams.durum ?? 'pending';
  const shown = (leaves ?? []).filter((l) => durum === 'hepsi' || l.status === durum);
  const me = (emps ?? []).find((e) => e.user_id === user.id);
  const askFor = canChange ? emps ?? [] : me ? [me] : [];
  const sel = searchParams.id === 'yeni' ? {} as any : (emps ?? []).find((e) => e.id === searchParams.id);

  return (
    <div>
      <PageHead title="Personel ve izin" kicker="İnsan Kaynakları">
        {canAdd && <Link href="/app/ik?id=yeni" scroll={false} className="btn-gold">Personel ekle</Link>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <Section title="Personel" sub="Yetkisi olmayan yalnız kendi kartını görür" pad={false}>
          <form className="flex gap-2 p-3"><input name="q" defaultValue={searchParams.q} placeholder="Sicil, ad, görev ara" className="input max-w-xs" /><button className="btn-ghost">Ara</button></form>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Sicil</th><th>Ad soyad</th><th>Görev</th><th>Birim</th><th>İşe giriş</th><th className="num">Kalan yıllık izin</th></tr></thead>
              <tbody>{list.map((e) => (
                <tr key={e.id}>
                  <td className="code">{e.reg_no}</td>
                  <td><Link href={`/app/ik?id=${e.id}`} scroll={false} className="text-gold hover:underline">{e.first_name} {e.last_name}</Link></td>
                  <td>{e.title ?? '—'}</td>
                  <td>{(units ?? []).find((u) => u.id === e.unit_id)?.name ?? '—'}</td>
                  <td>{fmtDate(e.start_date)}</td>
                  <td className={`num ${left(e) < 0 ? 'text-danger' : ''}`}>{fmtNum(left(e))} gün</td>
                </tr>))}</tbody>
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

        {!!askFor.length && (
          <Section title="İzin talebi">
            <form action={askLeave} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:items-end">
              <Field label="Personel"><select name="employee_id" className="input" defaultValue={me?.id}>{askFor.map((e) => <option key={e.id} value={e.id}>{e.first_name} {e.last_name}</option>)}</select></Field>
              <Field label="Tür"><select name="kind" className="input">{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label="Başlangıç" required><DateField name="start_date" required /></Field>
              <Field label="Bitiş" required><DateField name="end_date" required /></Field>
              <Field label="İş günü" required><input name="days" inputMode="decimal" required className="input" /></Field>
              <button className="btn-gold">Gönder</button>
            </form>
          </Section>)}

        <StatusTabs cur={durum} href={(k) => `/app/ik?durum=${k}`} tabs={[{ k: 'pending', l: 'Bekleyen', n: (leaves ?? []).filter((l) => l.status === 'pending').length, tone: 'warn' }, { k: 'approved', l: 'Onaylanan', tone: 'ok' }, { k: 'rejected', l: 'Reddedilen', tone: 'danger' }, { k: 'hepsi', l: 'Hepsi' }]} />
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Personel</th><th>Tür</th><th>Tarih</th><th className="num">Gün</th><th>Durum</th><th /></tr></thead>
            <tbody>{shown.map((l) => (
              <tr key={l.id}>
                <td>{who(l.employee_id)}</td><td>{KIND[l.kind]}</td><td>{fmtDate(l.start_date)} – {fmtDate(l.end_date)}</td><td className="num">{fmtNum(l.days)}</td>
                <td><StatusPill s={l.status} label={ST[l.status]} /></td>
                <td>{canDecide && l.status === 'pending' && l.employee_id !== me?.id && (
                  <form action={decideLeave} className="flex justify-end gap-2"><input type="hidden" name="id" value={l.id} />
                    <button name="status" value="approved" className="btn-ghost !py-1 text-[12px]">Onayla</button>
                    <button name="status" value="rejected" className="btn-danger !py-1 text-[12px]">Reddet</button></form>)}</td>
              </tr>))}</tbody>
          </table>
          {!shown.length && <Empty compact title="İzin kaydı yok" />}
        </div>
      </div>

      {sel && (
        <SidePanel title={sel.id ? `${sel.first_name} ${sel.last_name}` : 'Yeni personel'} close="/app/ik">
          <form action={saveEmployee} className="grid gap-3 sm:grid-cols-2" key={sel.id ?? 'yeni'}>
            {sel.id && <input type="hidden" name="id" value={sel.id} />}
            <Field label="Sicil no" required><input name="reg_no" defaultValue={sel.reg_no} required className="input" /></Field>
            <Field label="Görev"><input name="title" defaultValue={sel.title ?? ''} className="input" /></Field>
            <Field label="Ad" required><input name="first_name" defaultValue={sel.first_name} required className="input" /></Field>
            <Field label="Soyad" required><input name="last_name" defaultValue={sel.last_name} required className="input" /></Field>
            <Field label="E-posta"><input name="email" type="email" defaultValue={sel.email ?? ''} className="input" /></Field>
            <Field label="Telefon"><input name="phone" defaultValue={sel.phone ?? ''} className="input" /></Field>
            <Field label="İşe giriş" required><DateField name="start_date" defaultValue={sel.start_date ?? ''} required /></Field>
            <Field label="İşten ayrılış"><DateField name="end_date" defaultValue={sel.end_date ?? ''} /></Field>
            <Field label="Yıllık izin hakkı (gün)"><input name="annual_leave_days" inputMode="decimal" defaultValue={sel.annual_leave_days ?? 14} className="input" /></Field>
            <Field label="Birim"><select name="unit_id" defaultValue={sel.unit_id ?? ''} className="input"><option value="">— Birimsiz —</option>{(units ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
            <Field label="Not" wide><textarea name="note" defaultValue={sel.note ?? ''} rows={3} className="input" /></Field>
            {(sel.id ? canChange : canAdd) && <button className="btn-gold sm:col-span-2">Kaydet</button>}
          </form>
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
