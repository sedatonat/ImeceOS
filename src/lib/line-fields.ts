// The extra fields of requisition, order and request-for-quotation lines: one list for the forms and the saving.
import { L } from './tx';
import { str, num } from './form';

export type LineField = { key: string; label: string; type?: 'num' | 'date' | 'bool'; list?: 'categories' | 'brands' | 'materialTypes' };
const code: LineField[] = [
  { key: 'category_code', label: 'Category code', list: 'categories' }, { key: 'third_party_code', label: '3rd party stock code' },
  { key: 'brand', label: 'Brand' }, { key: 'model', label: 'Model' },
  { key: 'classification_1', label: 'Classification 1' }, { key: 'classification_2', label: 'Classification 2' },
];
/** Fields that stay editable on an approved order (database rule po_lines_lock). */
export const PO_FOLLOW_UP: LineField[] = L([
  { key: 'stock_status', label: 'Stock status' },
  { key: 'initial_supply_days', label: 'Initial supply duration (days)', type: 'num' }, { key: 'current_supply_days', label: 'Current supply duration (days)', type: 'num' },
  { key: 'initial_eta', label: 'Initial ETA', type: 'date' }, { key: 'current_eta', label: 'Current ETA', type: 'date' }, { key: 'confirmed_eta', label: 'Confirmed ETA', type: 'date' },
  { key: 'is_closed', label: 'Is closed', type: 'bool' },
]);
export const MR_LINE_EXTRA: LineField[] = L(code);
export const PO_LINE_EXTRA: LineField[] = L([
  ...code, { key: 'stock_code', label: 'Stock code' }, { key: 'stock_code_2', label: 'Stock code 2' }, { key: 'mr_ref_2', label: 'MR # 2' },
  { key: 'equipment_brand', label: 'Equipment brand', list: 'brands' }, { key: 'material_type', label: 'Material type', list: 'materialTypes' },
  { key: 'tag_no', label: 'Tag no.' }, { key: 'supplier_part_no', label: 'Supplier part no.' }, { key: 'notes', label: 'Notes' },
]);
export const RFQ_LINE_EXTRA: LineField[] = L([
  { key: 'material_type', label: 'Material type', list: 'materialTypes' }, { key: 'cost_code', label: 'Cost code' },
  { key: 'category_code', label: 'Category code', list: 'categories' }, { key: 'stock_code', label: 'Stock code' },
  { key: 'third_party_code', label: '3rd party stock code' }, { key: 'brand', label: 'Brand' }, { key: 'model', label: 'Model' },
  { key: 'required_date', label: 'Required date', type: 'date' }, { key: 'drawing_no', label: 'Drawing no.' },
  { key: 'manufacturer', label: 'Manufacturer' }, { key: 'system_code', label: 'System code' }, { key: 'size_info', label: 'Size' },
  { key: 'supplier_part_no', label: 'Supplier part no.' },
]);

/** Values of the fields that are on the form; a field that is not on it is left as it is. */
export function readFields(f: FormData, fields: LineField[]) {
  const out: Record<string, any> = {};
  for (const x of fields) {
    if (x.type === 'bool') { if (f.has(x.key + '_on')) out[x.key] = f.get(x.key) === 'on'; }
    else if (f.has(x.key)) out[x.key] = x.type === 'num' ? num(f, x.key) : str(f, x.key);
  }
  return out;
}
