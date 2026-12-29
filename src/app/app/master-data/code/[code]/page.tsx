import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { canWrite } from '@/lib/rights';
import { codesConnected, type SiteInfo } from '@/lib/material-code';
import { conditionName, conditionOf, FORMATS, LABEL_CSS, labelCard, labelOf } from '@/lib/material-label';
import SiteCode from '@/components/SiteCode';
import { May } from '@/components/ui';
import { tx, uiLang } from '@/lib/tx';
import { refreshSiteCode } from '../../code-actions';

/** One stock code as malzemekodu.com shows it: the full code and its parts, the brand and condition, the label. */
export default async function StockCode(props: { params: Promise<{ code: string }>; searchParams: Promise<{ brand?: string; condition?: string }> }) {
  const [{ code }, sp] = await Promise.all([props.params, props.searchParams]);
  const { supabase } = await requireActive();
  const { data: row } = await supabase.from('stock_codes').select('code, description, unit, status, site_info').eq('code', decodeURIComponent(code)).maybeSingle();
  if (!row) notFound();
  const may = await canWrite(supabase, ['stock_codes']);
  const info = (row.site_info as SiteInfo | null)?.fullCodes ? (row.site_info as SiteInfo) : null;
  const condition = conditionOf(sp.condition), brand = info?.brands.find((b) => b.suffix === sp.brand);
  const full = (brand ?? info)?.fullCodes[condition];
  const label = info ? labelOf(row.description, info, condition, brand?.suffix) : null;
  const parts: [string, string, string][] = info && full ? [
    [info.no, tx('Category'), (uiLang() === 'tr' ? info.category : info.categoryEn) || info.category],
    [row.code, tx('Common material'), tx('The same for equivalents')],
    ...(brand ? [[brand.suffix, tx('Brand and model'), brand.name] as [string, string, string]] : []),
    [`/${condition}`, tx('Condition'), conditionName(condition)],
    [full.slice(-1), tx('Check digit'), tx('Catches typing mistakes')],
  ] : [];
  return (
    <div>
      <PageHead title={row.description} kicker={tx('Stock code')} back={{ href: '/app/master-data?t=stok', label: tx('Stock codes') }} />
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_440px]">
        <section className="card space-y-4 p-4">
          <p className="overflow-x-auto text-[26px] font-bold [&>span]:!text-[26px]"><SiteCode code={row.code} full={full} /></p>
          {!info && <p className="text-[13px] text-muted">{tx('The full code and the label number of this code have not come from malzemekodu.com yet.')}</p>}
          {!!parts.length && <div className="overflow-x-auto"><table className="tbl w-full"><tbody>{parts.map(([part, name, text], i) => (
            <tr key={name}><td className={`code whitespace-nowrap ${i === 0 ? 'code-category' : ''}`}>{part}</td><td className="font-semibold">{name}</td><td>{text}</td></tr>))}</tbody></table></div>}
          {info && (
            <form className="flex flex-wrap items-end gap-2 text-[13px]">
              {!!info.brands.length && <label><span className="label">{tx('Brand and model')}</span>
                <select name="brand" defaultValue={brand?.suffix ?? ''} className="input"><option value="">{tx('Not stated')}</option>{info.brands.map((b) => <option key={b.suffix} value={b.suffix}>{b.name}</option>)}</select></label>}
              <label><span className="label">{tx('Condition')}</span>
                <select name="condition" defaultValue={condition} className="input">{(['SF', 'IE'] as const).map((c) => <option key={c} value={c}>{conditionName(c)}</option>)}</select></label>
              <button className="btn-ghost">{tx('Show')}</button>
            </form>
          )}
          <p className="text-[12px] text-muted">{tx('Unit')}: {row.unit ?? '—'}</p>
          {codesConnected() && <May write={may('stock_codes')} hide><form action={refreshSiteCode}><input type="hidden" name="code" value={row.code} /><button className="btn-ghost !py-1">{tx('Refresh from malzemekodu.com')}</button></form></May>}
        </section>
        {label && (
          <section className="card space-y-3 p-4">
            <p className="kicker">{tx('Label')}</p>
            <style dangerouslySetInnerHTML={{ __html: LABEL_CSS }} />
            <div className="overflow-x-auto" dir="ltr"><div className="inline-block rounded-lg border border-border bg-white" dangerouslySetInnerHTML={{ __html: labelCard(label, FORMATS[0]) }} /></div>
            <a className="btn-gold inline-block" target="_blank" href={`/api/material-label?codes=${encodeURIComponent(row.code)}&condition=${condition}${brand ? `&brand=${brand.suffix}` : ''}`}>{tx('Print the label')}</a>
          </section>
        )}
      </div>
    </div>
  );
}
