import { Lock, Unlock } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import { Empty, Pill, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { BCH_KIND_TR, COST_TYPES, ctName, loadProjects, STATUS_TR } from '@/lib/finance';
import { CostNav, Help, N0, ProjectBar } from '../nav';
import { saveBudgetLine, deleteBudgetLine } from '../actions';
import { createBudgetChange, setBudgetChangeStatus, setBudgetLock } from '../fin-actions';

export default async function Butce({ searchParams }: { searchParams: { p?: string; sekme?: string; durum?: string } }) {
  const { supabase, user } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const sekme = searchParams.sekme === 'degisiklik' ? 'degisiklik' : 'satirlar';
  const [{ data: rows }, { data: wps }, { data: bi }, { data: cc }, { data: wis }, { data: st }, { data: chg }] = await Promise.all([
    supabase.from('budget_lines').select('*').eq('project_id', pid).order('wps_code'),
    supabase.from('wps_nodes').select('code, name').order('code'), supabase.from('budget_items').select('code, name').order('code'), supabase.from('cost_codes').select('code, name').order('code').limit(1000),
    supabase.from('work_items').select('code, name').order('code'),
    supabase.from('fin_settings').select('*').eq('project_id', pid).maybeSingle(),
    supabase.from('fin_budget_changes').select('*, fin_budget_change_lines(*)').eq('project_id', pid).order('created_at', { ascending: false }),
  ]);
  const locked = !!st?.budget_locked;
  const tot = (rows ?? []).reduce((a, r) => a + Number(r.original_amount), 0);
  const durum = searchParams.durum ?? 'all';
  const list = (chg ?? []).filter((c) => durum === 'all' || c.status === durum);
  const cnt = (s: string) => (chg ?? []).filter((c) => c.status === s).length;
  const lines = Array.from({ length: 6 });
  return (
    <div>
      <PageHead title="Bütçe" kicker="Proje kontrol bütçesi · WPS × maliyet türü × maliyet kodu · kilit · bütçe değişiklikleri (BCH)" status={locked ? <Pill tone="ok">Kilitli</Pill> : <Pill tone="warn">Açık (taslak bütçe)</Pill>}>
        <form action={setBudgetLock}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="lock" value={locked ? '0' : '1'} /><button className="btn-ghost">{locked ? <><Unlock size={15} /> Kilidi aç (admin)</> : <><Lock size={15} /> Bütçeyi kilitle</>}</button></form>
      </PageHead>
      <CostNav at="/app/maliyet/butce" p={pid} />
      <Tabs base="/app/maliyet/butce" cur={sekme} keep={{ p: pid }} tabs={[['satirlar', 'Bütçe satırları'], ['degisiklik', `Bütçe değişiklikleri (${(chg ?? []).length})`]]} />
      <div className="space-y-4 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} keep={{ sekme }} />
        <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
        <datalist id="wi">{(wis ?? []).map((w: any) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
        <datalist id="cc">{(cc ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>

        {sekme === 'satirlar' && <>
          {locked
            ? <div className="card flex items-center gap-3 border-ok/40 p-3 text-[13px]"><Lock size={16} className="text-ok" /><span>Bütçe {fmtDateTime(st?.locked_at)} tarihinde kilitlendi. Orijinal tutarlar değişmez; değişiklikler <a className="text-gold underline" href={`/app/maliyet/butce?p=${pid}&sekme=degisiklik`}>bütçe değişikliği (BCH)</a> ile girilir (C-03).</span></div>
            : <form action={saveBudgetLine} className="card grid gap-2 p-4 sm:grid-cols-9">
                <input type="hidden" name="project_id" value={pid} />
                <input name="wps_code" list="wps" required placeholder="WPS *" className="input" />
                <select name="cost_type" className="input"><option value="">Maliyet türü</option>{COST_TYPES.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select>
                <input name="cost_code" list="cc" placeholder="Maliyet kodu" className="input" />
                <select name="budget_item" className="input"><option value="">Bütçe kalemi</option>{(bi ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {b.name}</option>)}</select>
                <input name="description" placeholder="Açıklama" className="input sm:col-span-2" /><input name="work_code" list="wi" placeholder="İş kalemi (BOQ)" className="input font-mono" />
                <input name="original_amount" placeholder="Orijinal bütçe" className="input" /><input name="currency" defaultValue="TRY" className="input" />
                <input name="qty" placeholder="Metraj" className="input" /><input name="unit" placeholder="Birim" className="input" /><button className="btn-gold">Ekle</button>
              </form>}
          <div className="card overflow-x-auto">
            <table className="tbl min-w-full"><thead><tr><th>WPS</th><th>Tür</th><th>Maliyet kodu</th><th>Bütçe kalemi</th><th>Açıklama</th><th className="text-end">Orijinal bütçe</th><th className="text-end">Eski onaylı değ.</th><th>PB</th><th></th></tr></thead>
              <tbody>{(rows ?? []).map((r) => locked ? (
                <tr key={r.id}><td className="code">{r.wps_code}</td><td>{ctName(r.cost_type)}</td><td>{r.cost_code ?? '—'}</td><td>{r.budget_item ?? '—'}</td><td>{r.description}</td><td className="text-end tabular-nums">{N0(Number(r.original_amount))}</td><td className="text-end tabular-nums">{Number(r.approved_changes) ? N0(Number(r.approved_changes)) : '—'}</td><td>{r.currency}</td><td /></tr>
              ) : (
                <tr key={r.id}><td colSpan={9} className="!p-0">
                  <form action={saveBudgetLine} className="grid grid-cols-9 items-center gap-1 px-2 py-1">
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="project_id" value={pid} />
                    <input name="wps_code" defaultValue={r.wps_code} list="wps" className="input !py-1 font-mono text-[12px]" />
                    <select name="cost_type" defaultValue={r.cost_type ?? ''} className="input !py-1"><option value="">—</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select>
                    <input name="cost_code" defaultValue={r.cost_code ?? ''} list="cc" className="input !py-1" /><input name="budget_item" defaultValue={r.budget_item ?? ''} className="input !py-1" />
                    <input name="description" defaultValue={r.description ?? ''} className="input !py-1" /><input type="hidden" name="work_code" value={r.work_code ?? ''} /><input type="hidden" name="qty" value={r.qty ?? ''} /><input type="hidden" name="unit" value={r.unit ?? ''} />
                    <input name="original_amount" defaultValue={r.original_amount} className="input !py-1 text-end" /><input name="approved_changes" defaultValue={r.approved_changes} className="input !py-1 text-end" title="Eski alan; yeni değişiklikler BCH ile" />
                    <input name="currency" defaultValue={r.currency} className="input !py-1" /><div className="flex gap-1"><button className="btn-ghost !py-1 text-[12px]">Kaydet</button><button formAction={deleteBudgetLine} className="text-[12px] text-danger">Sil</button></div>
                  </form></td></tr>))}</tbody>
              <tfoot><tr className="font-semibold"><td colSpan={5}>Toplam orijinal (para birimi karışık olabilir)</td><td className="text-end tabular-nums">{N0(tot)}</td><td colSpan={3} /></tr></tfoot></table>
            {!rows?.length && <Empty title="Bütçe satırı yok" text="Kazanılan teklifin WPS'i projenin bütçesi olur (B-03). Satırları yukarıdan girin, sonra bütçeyi kilitleyin." />}
          </div>
          <Help><p>Bütçe kilitlenene kadar satırlar serbestçe düzenlenir (taslak bütçe). Kilitlendikten sonra orijinal tutar veritabanı düzeyinde korunur; her değişiklik numaralı, gerekçeli ve onaylı bir <b>bütçe değişikliği (BCH)</b> olarak raporun B kolonuna düşer. Kilidi yalnız admin açabilir.</p></Help>
        </>}

        {sekme === 'degisiklik' && <>
          <Section title="Yeni bütçe değişikliği" sub="Transfer ve yedek akçe kullanımında satır toplamı 0 olmalı · kapsam değişikliği bütçeyi büyütür/küçültür">
            <form action={createBudgetChange} className="space-y-3">
              <input type="hidden" name="project_id" value={pid} />
              <div className="grid gap-2 sm:grid-cols-4">
                <input name="title" required placeholder="Başlık *" className="input sm:col-span-2" />
                <select name="kind" className="input">{Object.entries(BCH_KIND_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <input name="reason" placeholder="Gerekçe" className="input" />
              </div>
              <div className="grid gap-1.5">
                {lines.map((_, i) => <div key={i} className="grid grid-cols-[1fr_140px_160px_2fr] gap-1.5">
                  <input name={`wps_code_${i}`} list="wps" placeholder={i === 0 ? 'Kaynak WPS (−)' : i === 1 ? 'Hedef WPS (+)' : 'WPS'} className="input !py-1.5 font-mono text-[12px]" />
                  <select name={`cost_type_${i}`} className="input !py-1.5"><option value="">Tür</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select>
                  <input name={`amount_${i}`} placeholder={i === 0 ? '-1.000.000' : 'Tutar (±)'} className="input !py-1.5 text-end" />
                  <input name={`note_${i}`} placeholder="Not" className="input !py-1.5" />
                </div>)}
              </div>
              <div className="flex gap-2"><button className="btn-ghost">Taslak kaydet</button><button name="submit" value="1" className="btn-gold">Onaya gönder</button></div>
            </form>
          </Section>
          <StatusTabs cur={durum} href={(k) => `/app/maliyet/butce?p=${pid}&sekme=degisiklik&durum=${k}`} tabs={[{ k: 'all', l: 'Tümü', n: chg?.length }, { k: 'pending', l: 'Onay bekliyor', n: cnt('pending'), tone: 'warn' }, { k: 'draft', l: 'Taslak', n: cnt('draft') }, { k: 'approved', l: 'Onaylı', n: cnt('approved'), tone: 'ok' }, { k: 'rejected', l: 'Reddedildi', n: cnt('rejected'), tone: 'danger' }]} />
          <div className="space-y-3">
            {list.map((c) => { const ls = (c.fin_budget_change_lines ?? []) as any[]; const sum = ls.reduce((a, l) => a + Number(l.amount), 0); const mine = c.created_by === user.id; return (
              <div key={c.id} className="card">
                <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-3">
                  <span className="code text-gold">{c.number}</span><span className="font-semibold">{c.title}</span><StatusPill s={c.status} label={STATUS_TR[c.status]} /><span className="chip">{BCH_KIND_TR[c.kind]}</span>
                  <span className="ms-auto text-[12px] text-muted">{fmtDateTime(c.created_at)} · net <b className="tabular-nums text-ink">{N0(sum)}</b></span>
                </div>
                <table className="tbl min-w-full"><tbody>{ls.map((l) => <tr key={l.id}><td className="code w-32">{l.wps_code}</td><td className="w-24">{l.cost_type ?? '—'}</td><td>{l.note ?? ''}</td><td className={`text-end tabular-nums ${Number(l.amount) < 0 ? 'text-danger' : 'text-ok'}`}>{N0(Number(l.amount))}</td></tr>)}</tbody></table>
                <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[12px]">
                  {c.reason && <span className="me-auto text-muted">Gerekçe: {c.reason}</span>}
                  {c.status === 'draft' && <form action={setBudgetChangeStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="pending" /><button className="btn-ghost !py-1 text-[12px]">Onaya gönder</button></form>}
                  {c.status === 'pending' && <>
                    <form action={setBudgetChangeStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold !py-1 text-[12px]" disabled={mine} title={mine ? 'Hazırlayan onaylayamaz' : ''}>Onayla</button></form>
                    <form action={setBudgetChangeStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="rejected" /><button className="btn-danger !py-1 text-[12px]">Reddet</button></form></>}
                  {['draft', 'pending'].includes(c.status) && <form action={setBudgetChangeStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="void" /><button className="text-muted hover:text-danger">İptal et</button></form>}
                </div>
              </div>); })}
            {!list.length && <div className="card"><Empty title="Bütçe değişikliği yok" text="Transfer, yedek akçe kullanımı ve kapsam değişiklikleri burada izlenir; değişiklik olayından da üretilebilir." /></div>}
          </div>
        </>}
      </div>
    </div>
  );
}
