import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, SidePanel, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { handleTicket, openTicket, saveAsset } from './actions';

const ST: Record<string, string> = { open: 'Açık', in_progress: 'İşlemde', done: 'Çözüldü', cancelled: 'İptal' };
const AST: Record<string, string> = { stock: 'Depoda', in_use: 'Kullanımda', repair: 'Onarımda', retired: 'Hurda' };
const PR: Record<string, string> = { low: 'Düşük', normal: 'Normal', urgent: 'Acil' };
const CAT: Record<string, string> = { hardware: 'Donanım', software: 'Yazılım', account: 'Hesap / yetki', network: 'Ağ / internet', other: 'Diğer' };
const SLA = 'Hedef (yanıt / çözüm): Acil 1 / 8 saat · Normal 4 / 24 saat · Düşük 8 / 72 saat';
/** Gecikme kaydın üzerinde gösterilir, kişinin değil. */
function late(t: any, now: number) {
  if (t.status === 'done' || t.status === 'cancelled') return null;
  if (t.resolve_due_at && Date.parse(t.resolve_due_at) < now) return 'Çözüm gecikti';
  if (!t.first_response_at && t.response_due_at && Date.parse(t.response_due_at) < now) return 'Yanıt gecikti';
  return null;
}

export default async function IT({ searchParams }: { searchParams: { durum?: string; id?: string; q?: string } }) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const [handle, seeAssets, addAsset, changeAsset, { data: tickets }, { data: assets }] = await Promise.all([
    has('it.tickets.change'), has('it.assets.view'), has('it.assets.create'), has('it.assets.change'),
    supabase.from('it_tickets').select('*').order('created_at', { ascending: false }).limit(300),
    supabase.from('it_assets').select('*').order('tag'),
  ]);
  const [{ data: staff }, { data: people }] = await Promise.all([
    handle ? supabase.rpc('core_holders_of', { p_key: 'it.tickets.change' }) : Promise.resolve({ data: [] }),
    addAsset || changeAsset ? supabase.rpc('hr_employee_picker') : Promise.resolve({ data: [] }),
  ]);
  const staffName = (id?: string | null) => ((staff ?? []) as { user_id: string; name: string }[]).find((x) => x.user_id === id)?.name ?? null;
  const now = Date.now();
  const lateCount = (tickets ?? []).filter((t) => late(t, now)).length;
  const durum = searchParams.durum ?? 'open';
  const shown = (tickets ?? []).filter((t) => durum === 'hepsi' || (durum === 'gecikmis' ? late(t, Date.now()) : t.status === durum));
  const count = (s: string) => (tickets ?? []).filter((t) => t.status === s).length;
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (assets ?? []).filter((a) => !q || `${a.tag} ${a.model ?? ''} ${a.holder ?? ''} ${a.serial_no ?? ''}`.toLocaleLowerCase('tr-TR').includes(q));
  const sel = searchParams.id === 'yeni' ? {} as any : (assets ?? []).find((a) => a.id === searchParams.id);

  return (
    <div>
      <PageHead title="Destek ve varlıklar" kicker="Bilgi İşlem">
        {addAsset && <Link href="/app/bt?id=yeni" scroll={false} className="btn-ghost">Varlık ekle</Link>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <Section title="Destek iste" sub={SLA}>
          <form action={openTicket} className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
            <Field label="Sorun" required><input name="title" required className="input" /></Field>
            <Field label="Konu"><select name="category" defaultValue="other" className="input">{Object.entries(CAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Öncelik"><select name="priority" defaultValue="normal" className="input">{Object.entries(PR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <button className="btn-gold">Gönder</button>
            <Field label="Ayrıntı" wide><textarea name="description" rows={2} className="input" /></Field>
          </form>
        </Section>
        <StatusTabs cur={durum} href={(k) => `/app/bt?durum=${k}`} tabs={[{ k: 'open', l: 'Açık', n: count('open'), tone: 'warn' }, { k: 'in_progress', l: 'İşlemde', n: count('in_progress'), tone: 'gold' }, { k: 'gecikmis', l: 'Geciken', n: lateCount, tone: 'danger' }, { k: 'done', l: 'Çözülen', tone: 'ok' }, { k: 'hepsi', l: 'Hepsi' }]} />
        <Section title={handle ? 'Destek talepleri' : 'Taleplerim'} pad={false}>
          {!shown.length && <Empty compact title="Talep yok" />}
          <ul className="divide-y divide-border/70">{shown.map((t) => (
            <li key={t.id} className="px-4 py-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{t.title}</span><StatusPill s={t.status} label={ST[t.status]} />{t.priority === 'urgent' && <StatusPill s="urgent" label="Acil" />}<Pill tone="muted" dot={false}>{CAT[t.category] ?? 'Diğer'}</Pill>{late(t, now) && <Pill tone="danger">{late(t, now)}</Pill>}<span className="ms-auto text-[11px] text-muted">{fmtDateTime(t.created_at)}</span></div>
              <p className="mt-0.5 text-[11px] text-muted">{t.first_response_at ? `İlk yanıt ${fmtDateTime(t.first_response_at)}` : `Yanıt hedefi ${fmtDateTime(t.response_due_at)}`} · Çözüm hedefi {fmtDateTime(t.resolve_due_at)}{staffName(t.assigned_to) ? ` · Atanan: ${staffName(t.assigned_to)}` : t.assigned_to === user.id ? ' · Size atandı' : ''}</p>
              {t.description && <p className="mt-1 text-muted">{t.description}</p>}
              {t.answer && <p className="mt-1 rounded-lg bg-surface-2 px-2 py-1">{t.answer}</p>}
              {handle && t.status !== 'done' && t.status !== 'cancelled' && (
                <form action={handleTicket} className="mt-2 flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={t.id} />
                  <select name="assigned_to" defaultValue={t.assigned_to ?? ''} className="input !w-auto" aria-label="Atanan kişi"><option value="">— Atanmadı —</option>{((staff ?? []) as { user_id: string; name: string }[]).map((x) => <option key={x.user_id} value={x.user_id}>{x.name}</option>)}</select>
                  <select name="priority" defaultValue={t.priority} className="input !w-auto" aria-label="Öncelik">{Object.entries(PR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <input name="answer" defaultValue={t.answer ?? ''} placeholder="Yanıt / yapılan" className="input min-w-0 flex-1" />
                  <button name="status" value="in_progress" className="btn-ghost">İşleme al</button>
                  <button name="status" value="done" className="btn-gold">Çözüldü</button>
                </form>)}
            </li>))}</ul>
        </Section>
        {seeAssets && (
          <Section title="Varlıklar" pad={false}>
            <form className="flex gap-2 p-3"><input name="q" defaultValue={searchParams.q} placeholder="Etiket, model, kullanan ara" className="input max-w-xs" /><button className="btn-ghost">Ara</button></form>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Etiket</th><th>Tür</th><th>Model</th><th>Kullanan</th><th>Garanti</th><th>Durum</th></tr></thead>
                <tbody>{list.map((a) => (
                  <tr key={a.id}><td><Link href={`/app/bt?id=${a.id}`} scroll={false} className="code text-gold hover:underline">{a.tag}</Link></td><td>{a.kind}</td><td>{a.model ?? '—'}</td><td>{a.holder ?? '—'}{a.employee_id && <span className="ms-1 text-[11px] text-ok" title="Personel kartına bağlı">●</span>}</td><td>{fmtDate(a.warranty_end)}</td><td><StatusPill s={a.status} label={AST[a.status]} /></td></tr>))}</tbody>
              </table>
            </div>
            {!list.length && <Empty compact title="Varlık kaydı yok" />}
          </Section>)}
      </div>
      {sel && (
        <SidePanel title={sel.id ? sel.tag : 'Yeni varlık'} close="/app/bt">
          <form action={saveAsset} className="grid gap-3 sm:grid-cols-2" key={sel.id ?? 'yeni'}>
            {sel.id && <input type="hidden" name="id" value={sel.id} />}
            <Field label="Etiket" required><input name="tag" defaultValue={sel.tag} required className="input" /></Field>
            <Field label="Tür"><input name="kind" defaultValue={sel.kind ?? 'laptop'} className="input" /></Field>
            <Field label="Model"><input name="model" defaultValue={sel.model ?? ''} className="input" /></Field>
            <Field label="Seri no"><input name="serial_no" defaultValue={sel.serial_no ?? ''} className="input" /></Field>
            <Field label="Zimmetli personel" hint="Kart seçilirse zimmet personelin kartında görünür ve çıkışta iadesi istenir."><select name="employee_id" defaultValue={sel.employee_id ?? ''} className="input"><option value="">— Kart seçilmedi —</option>{((people ?? []) as { id: string; reg_no: string; name: string }[]).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.reg_no}</option>)}</select></Field>
            <Field label="Kullanan (serbest metin)" hint="Kartı olmayan kişi ya da ekip için."><input name="holder" defaultValue={sel.holder ?? ''} className="input" /></Field>
            <Field label="Durum"><select name="status" defaultValue={sel.status ?? 'stock'} className="input">{Object.entries(AST).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Garanti bitişi"><DateField name="warranty_end" defaultValue={sel.warranty_end ?? ''} /></Field>
            {(sel.id ? changeAsset : addAsset) && <button className="btn-gold sm:col-span-2">Kaydet</button>}
          </form>
        </SidePanel>)}
    </div>
  );
}
