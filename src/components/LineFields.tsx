import DateField from '@/components/DateField';
import type { LineField } from '@/lib/line-fields';
import type { ProcLookups } from '@/lib/lookups';
import { figureInput, figureMode } from '@/lib/format';

/** Inputs for the extra line fields; lists come from the definition tables. */
export default function LineFields({ fields, lk, row, id }: { fields: LineField[]; lk: ProcLookups; row?: any; id: string }) {
  const opts = (l?: string) => (l === 'categories' ? lk.categories.map((c) => ({ v: c.code, t: c.name })) : l === 'brands' ? lk.brands.map((v) => ({ v, t: v })) : lk.materialTypes.map((v) => ({ v, t: v })));
  return (
    <>
      {fields.map((f) => f.type === 'bool' ? (
        <label key={f.key} className="flex items-end gap-2 pb-2 text-[13px]"><input type="hidden" name={f.key + '_on'} value="1" /><input type="checkbox" name={f.key} defaultChecked={!!row?.[f.key]} />{f.label}</label>
      ) : (
        <label key={f.key} className="text-[11px] text-muted">{f.label}
          {f.type === 'date' ? <DateField name={f.key} defaultValue={row?.[f.key] ?? ''} className="input !py-1" />
            : <input name={f.key} defaultValue={f.type === 'num' ? figureInput(f.key, row?.[f.key]) : row?.[f.key] ?? ''} inputMode={f.type === 'num' ? figureMode(f.key) : undefined} list={f.list ? `${id}-${f.key}` : undefined} autoComplete="off" className="input !py-1" />}
          {f.list && <datalist id={`${id}-${f.key}`}>{opts(f.list).map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</datalist>}
        </label>
      ))}
    </>
  );
}
