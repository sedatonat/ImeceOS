import { Fragment } from 'react';
import { Lock } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { addMonths, ADJ_TR, fxHistory, loadCost, loadProjects, resolveCur, loadRevenue, rollup, thisMonth, totals, wip } from '@/lib/finance';
import { CostNav, Help, N0, P0, ProjectBar } from '../nav';
import { addCvrAdjustment, cvrAction, deleteCvrAdjustment } from '../fin-actions';

/** Aylık maliyet–değer mutabakatı (CVR) ve dönem kapanışı (C-12). */
export default async function CVR({ searchParams }: { searchParams: { p?: string; period?: string; pb?: string; kur?: string } }) {
  const { supabase, user, profile } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const period = /^\d{4}-\d{2}$/.test(searchParams.period ?? '') ? searchParams.period! : addMonths(thisMonth(), -1);
  const [{ data: per }, { data: adj }, { data: hist }, { data: wps }] = await Promise.all([
    supabase.from('fin_periods').select('*').eq('project_id', pid).eq('period', period).maybeSingle(),
    supabase.from('fin_cvr_adjustments').select('*').eq('project_id', pid).eq('period', period).order('created_at'),
    supabase.from('fin_periods').select('period, status, cvr, closed_at').eq('project_id', pid).order('period', { ascending: false }).limit(12),
    supabase.from('wps_nodes').select('code, name').order('code'),
  ]);
  const closed = per?.status === 'closed';
  const fx = await fxHistory(supabase, C.cur, C.fxMode);
  const conv = (o: any, p?: string) => Object.fromEntries(Object.entries(o ?? {}).map(([k, x]) => [k, typeof x === 'number' && k !== 'pct' ? fx.at(x, p) : x]));
  let v: any = conv(per?.cvr, period);
  if (!closed) {
    const [d, rev] = await Promise.all([loadCost(supabase, pid, null, C.cur), loadRevenue(supabase, pid, C.cur)]);
    const T = totals(rollup(d)); const w = wip(T, rev);
    let costAdj = 0, valueAdj = 0;
    for (const a of adj ?? []) { const [, sign, side] = ADJ_TR[a.kind]; if (side === 'cost') costAdj += sign * Number(a.amount); else valueAdj += sign * Number(a.amount); }
    v = { cost: T.act, costAdj, adjCost: T.act + costAdj, value: rev.billed, valueAdj, adjValue: rev.billed + valueAdj, margin: rev.billed + valueAdj - (T.act + costAdj), revised_budget: T.rb, eac: T.eac, revenue: rev.revised, forecastMargin: w.margin, earned: w.earned, overUnder: w.overUnder, pct: w.pct };
  }
  const mPct = v.adjValue ? v.margin / v.adjValue : 0, fPct = v.revenue ? v.forecastMargin / v.revenue : 0;
  const prep = !!per?.prepared_by, mine = per?.prepared_by === user.id;
  const months = Array.from({ length: 12 }, (_, i) => addMonths(thisMonth(), -i));
  return (
    <div>
      <PageHead title="CVR · dönem kapanışı" kicker="Maliyet–değer mutabakatı · tahakkuk, karşılık, onaylanmamış iş · WIP · dönem kilidi" status={closed ? <Pill tone="ok">Kapalı</Pill> : prep ? <Pill tone="warn">Hazırlandı · kapanış bekliyor</Pill> : <Pill tone="gold">Açık</Pill>}>
        {!closed && !prep && <form action={cvrAction}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="period" value={period} /><input type="hidden" name="act" value="prepare" /><button className="btn-gold">Hazırlandı</button></form>}
        {!closed && prep && <form action={cvrAction}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="period" value={period} /><input type="hidden" name="act" value="close" /><button className="btn-gold" disabled={mine} title={mine ? 'Hazırlayan kapatamaz (C-14)' : ''}><Lock size={15} /> Dönemi kapat</button></form>}
        {closed && profile.role === 'admin' && <form action={cvrAction}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="period" value={period} /><input type="hidden" name="act" value="reopen" /><button className="btn-ghost">Yeniden aç (admin)</button></form>}
      </PageHead>
      <CostNav at="/app/maliyet/cvr" p={pid} pb={C.pb} kur={C.kur} />
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C}>
          <select name="period" defaultValue={period} className="input !w-36 font-mono">{months.map((m) => <option key={m} value={m}>{m}</option>)}</select>
        </ProjectBar>
        {closed && <p className="card flex items-center gap-2 border-ok/40 p-3 text-[13px]"><Lock size={15} className="text-ok" /> {period} dönemi {fmtDateTime(per?.closed_at)} tarihinde kapandı; rakamlar dondurulmuş kayıttır ({C.cur}, {fx.note}). Bu döneme doğrudan maliyet ve düzeltme girilemez.</p>}
        <StatGrid cols={4}>
          <Stat label="Düzeltilmiş değer" value={N0(v.adjValue)} sub={`Onaylı hakediş ${N0(v.value)} · düzeltme ${N0(v.valueAdj)}`} />
          <Stat label="Düzeltilmiş maliyet" value={N0(v.adjCost)} sub={`Gerçekleşen ${N0(v.cost)} · düzeltme ${N0(v.costAdj)}`} />
          <Stat label="Dönem sonu marj (CVR)" value={N0(v.margin)} tone={v.margin < 0 ? 'danger' : 'ok'} sub={`${P0(mPct)} değere göre`} />
          <Stat label="Tamamlanma marjı (tahmin)" value={N0(v.forecastMargin)} tone={v.forecastMargin < 0 ? 'danger' : 'ok'} sub={`${P0(fPct)} · sözleşme ${N0(v.revenue)} − EAC ${N0(v.eac)}`} />
        </StatGrid>

        <div className="grid gap-5 xl:grid-cols-2">
          <Section title="Mutabakat" sub="İngiltere CVR deseni: değer ve maliyet ayrı ayrı düzeltilir">
            <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
              <dt className="font-semibold">Değer</dt><dd />
              <dt>Onaylı hakediş (kümülatif brüt)</dt><dd className="text-end tabular-nums">{N0(v.value)}</dd>
              {(['UNCERT_VALUE', 'VAR_VALUE', 'OVERMEASURE'] as const).map((k) => { const s = (adj ?? []).filter((a) => a.kind === k).reduce((x, a) => x + Number(a.amount), 0); return s ? <Fragment key={k}><dt className="ps-3 text-muted">{ADJ_TR[k][0]}</dt><dd className="text-end tabular-nums">{ADJ_TR[k][1] < 0 ? '− ' : '+ '}{N0(s)}</dd></Fragment> : null; })}
              <dt className="border-t border-border pt-1.5 font-semibold">Düzeltilmiş değer</dt><dd className="border-t border-border pt-1.5 text-end font-semibold tabular-nums">{N0(v.adjValue)}</dd>
              <dt className="pt-3 font-semibold">Maliyet</dt><dd />
              <dt>Gerçekleşen (fatura + hakediş + doğrudan)</dt><dd className="text-end tabular-nums">{N0(v.cost)}</dd>
              {(['ACCRUAL', 'PROVISION', 'PREPAY'] as const).map((k) => { const s = (adj ?? []).filter((a) => a.kind === k).reduce((x, a) => x + Number(a.amount), 0); return s ? <Fragment key={k}><dt className="ps-3 text-muted">{ADJ_TR[k][0]}</dt><dd className="text-end tabular-nums">{ADJ_TR[k][1] < 0 ? '− ' : '+ '}{N0(s)}</dd></Fragment> : null; })}
              <dt className="border-t border-border pt-1.5 font-semibold">Düzeltilmiş maliyet</dt><dd className="border-t border-border pt-1.5 text-end font-semibold tabular-nums">{N0(v.adjCost)}</dd>
              <dt className="border-t-2 border-border pt-2 text-[15px] font-semibold">Marj</dt><dd className={`border-t-2 border-border pt-2 text-end text-[15px] font-semibold tabular-nums ${v.margin < 0 ? 'text-danger' : 'text-ok'}`}>{N0(v.margin)}</dd>
            </dl>
          </Section>
          <Section title="WIP (hakediş durumu)" sub="Vista / Sage Intacct WIP çizelgesi">
            <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
              <dt>Revize sözleşme</dt><dd className="text-end tabular-nums">{N0(v.revenue)}</dd>
              <dt>EAC</dt><dd className="text-end tabular-nums">{N0(v.eac)}</dd>
              <dt>Tamamlanma % (gerçekleşen ÷ EAC)</dt><dd className="text-end tabular-nums">{P0(v.pct)}</dd>
              <dt>Kazanılmış hasılat</dt><dd className="text-end tabular-nums">{N0(v.earned)}</dd>
              <dt>Faturalanan (onaylı hakediş)</dt><dd className="text-end tabular-nums">{N0(v.value)}</dd>
              <dt className="border-t border-border pt-1.5 font-semibold">{v.overUnder >= 0 ? 'Fazla faturalama' : 'Eksik faturalama'}</dt><dd className={`border-t border-border pt-1.5 text-end font-semibold tabular-nums ${v.overUnder < 0 ? 'text-warn' : ''}`}>{N0(Math.abs(v.overUnder))}</dd>
              <dt>Bugüne kadar kâr (kazanılmış − gerçekleşen)</dt><dd className="text-end tabular-nums">{N0(v.earned - v.cost)}</dd>
            </dl>
          </Section>
        </div>

        <Section title={`Düzeltmeler · ${period}`} sub="Her düzeltme kodlu ve gerekçeli; dönem kapanınca kilitlenir" pad={false}>
          <table className="tbl min-w-full"><thead><tr><th>Tür</th><th>WPS</th><th>Gerekçe</th><th className="text-end">Tutar</th><th></th></tr></thead>
            <tbody>{(adj ?? []).map((a) => <tr key={a.id}><td className="text-[12px]">{ADJ_TR[a.kind]?.[0]}</td><td className="code">{a.wps_code ?? '—'}</td><td>{a.reason}</td><td className="text-end tabular-nums">{N0(Number(a.amount))}</td><td>{!closed && <form action={deleteCvrAdjustment}><input type="hidden" name="id" value={a.id} /><button className="text-[12px] text-danger">Sil</button></form>}</td></tr>)}</tbody></table>
          {!adj?.length && <Empty compact title="Düzeltme yok" text="Faturası gelmemiş maliyet (tahakkuk), gelecek zarar karşılığı, onaylanmamış iş değeri burada girilir." />}
          {!closed && <form action={addCvrAdjustment} className="grid gap-2 border-t border-border bg-surface-2/40 p-3 sm:grid-cols-[220px_120px_1fr_140px_auto]">
            <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
            <input type="hidden" name="project_id" value={pid} /><input type="hidden" name="period" value={period} />
            <select name="kind" className="input">{Object.entries(ADJ_TR).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
            <input name="wps_code" list="wps" placeholder="WPS" className="input font-mono" />
            <input name="reason" required placeholder="Gerekçe *" className="input" />
            <input name="amount" required placeholder="Tutar *" className="input text-end" />
            <button className="btn-gold">Ekle</button>
          </form>}
        </Section>

        <Section title="Dönem geçmişi" pad={false}>
          <table className="tbl min-w-full"><thead><tr><th>Dönem</th><th>Durum</th><th className="text-end">Düz. değer</th><th className="text-end">Düz. maliyet</th><th className="text-end">Marj</th><th className="text-end">EAC</th><th className="text-end">Tahmin marjı</th><th>Kapanış</th></tr></thead>
            <tbody>{(hist ?? []).map((h) => { const c = conv(h.cvr, h.period) as any; return <tr key={h.period}><td><a href={`/app/maliyet/cvr?p=${pid}&period=${h.period}`} className="code text-gold">{h.period}</a></td><td>{h.status === 'closed' ? <Pill tone="ok">Kapalı</Pill> : <Pill tone="gold">Açık</Pill>}</td><td className="text-end tabular-nums">{N0(c.adjValue)}</td><td className="text-end tabular-nums">{N0(c.adjCost)}</td><td className={`text-end tabular-nums ${c.margin < 0 ? 'text-danger' : ''}`}>{N0(c.margin)}</td><td className="text-end tabular-nums">{N0(c.eac)}</td><td className="text-end tabular-nums">{N0(c.forecastMargin)}</td><td className="text-[12px] text-muted">{fmtDateTime(h.closed_at)}</td></tr>; })}</tbody></table>
          {!hist?.length && <Empty compact title="Henüz dönem kaydı yok" />}
        </Section>
        <Help>
          <p>Her ay sonunda: (1) faturası gelmemiş ama yapılmış iş için <b>tahakkuk</b>, gelecek zararlar için <b>karşılık</b> girilir; (2) işverenin henüz onaylamadığı iş değeri ve fazla ölçüm düzeltilir; (3) maliyet kontrol "Hazırlandı" der; (4) başka bir yetkili dönemi kapatır. Kapanışta CVR, WIP ve tahmin anlık görüntüsü dondurulur; kapalı döneme doğrudan maliyet ve düzeltme yazılamaz (veritabanı tetikleyicisi). Kapalı dönemi yalnız admin açar.</p>
          <p>Açık dönemde değerler bugünkü verilerden hesaplanır (onaylı hakediş ve gerçekleşen bugünkü kümülatiftir).</p>
        </Help>
      </div>
    </div>
  );
}
