import { L } from './tx';

export type MField = { key: string; label: string; type?: 'text' | 'num' | 'bool' | 'select'; options?: [string, string][]; required?: boolean; ref?: string };
export type MTable = { key: string; table: string; title: string; desc: string; pk: string[]; fields: MField[]; order: string; group: string };

export const ROLES = L<[string, string][]>([
  ['originator', 'Requisitioner'], ['cost_control', 'Cost control'], ['budget_owner', 'Budget owner (BLIO)'], ['materials_manager', 'Materials manager'],
  ['material_code_check', 'Material code check'], ['procurement_manager', 'Procurement manager'], ['buyer', 'Buyer'], ['project_manager', 'Project manager'],
  ['construction_manager', 'Construction manager'], ['general_manager', 'General manager'], ['warehouse_manager', 'Warehouse manager'], ['qc_manager', 'QA/QC manager'],
  ['hse_manager', 'HSE manager'], ['finance', 'Finance department'], ['design_quality', 'Design & quality'], ['logistics', 'Logistics'],
]);

export const MASTER_DEFS: MTable[] = [
  { key: 'stok', table: 'stock_codes', group: 'Material', title: 'Stock codes', desc: 'Material catalogue: group, unit, attributes. Choosing a stock code on a line fills the unit automatically; a closed code cannot be selected.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'description', label: 'Item description', required: true }, { key: 'group_code', label: 'Material group', type: 'select', ref: 'material_groups' }, { key: 'unit', label: 'Unit', type: 'select', ref: 'units' }, { key: 'status', label: 'Status', type: 'select', options: [['draft', 'Draft (under check)'], ['approved', 'Approved'], ['closed', 'Closed']] }] },
  { key: 'grup', table: 'material_groups', group: 'Material', title: 'Material groups', desc: 'Group (brick) of the stock codes; linked to a category code.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'category_code', label: 'Category', type: 'select', ref: 'category_codes' }] },
  { key: 'kategori', table: 'category_codes', group: 'Material', title: 'Category codes', desc: 'Procurement and reporting class (vendor market group). Vendor suggestions are made by this code.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'owner', label: 'Category owner' }, { key: 'is_active', label: 'Active', type: 'bool' }] },
  { key: 'emtia', table: 'commodity_codes', group: 'Material', title: 'Commodity codes', desc: 'Code prepared by engineering; it goes into MR and PO numbers. Family: C civil, E electrical, M mechanical, U machinery, T temporary, S service.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'family', label: 'Family' }, { key: 'is_active', label: 'Active', type: 'bool' }] },
  { key: 'birim', table: 'units', group: 'Material', title: 'Units', desc: 'Readable unit names, bilingual.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Turkish', required: true }, { key: 'name_en', label: 'English' }] },
  { key: 'donusum', table: 'unit_conversions', group: 'Material', title: 'Unit conversions', desc: 'Conversion factor when the line unit differs from the stock code unit.', pk: ['from_unit', 'to_unit'], order: 'from_unit',
    fields: [{ key: 'from_unit', label: 'Source', type: 'select', ref: 'units', required: true }, { key: 'to_unit', label: 'Target', type: 'select', ref: 'units', required: true }, { key: 'factor', label: 'Factor', type: 'num', required: true }] },
  { key: 'bolum', table: 'divisions', group: 'Numbering', title: 'Divisions', desc: 'Second part of the MR/PO number.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }] },
  { key: 'maliyet', table: 'cost_codes', group: 'Cost', title: 'Cost codes', desc: 'Cost codes linked to a WPS node.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'wps_code', label: 'WPS' }] },
  { key: 'blio', table: 'budget_items', group: 'Cost', title: 'Budget items (BLIO)', desc: 'A requisition selects a BLIO; only cost codes linked to that BLIO can be chosen on its lines.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'project_id', label: 'Project', type: 'select', ref: 'projects' }] },
  { key: 'onay', table: 'approval_matrix', group: 'Authorisation', title: 'Approval matrix (DoA)', desc: 'Approval steps by document type; a step applies to documents above its amount threshold (TRY).', pk: ['id'], order: 'doc_type',
    fields: [{ key: 'doc_type', label: 'Source document', type: 'select', options: [['mr', 'MR'], ['po', 'PO / SO / SC'], ['receipt', 'Goods receipt (MRR)']], required: true }, { key: 'step', label: 'Step', type: 'num', required: true }, { key: 'role_name', label: 'Role', type: 'select', options: ROLES, required: true }, { key: 'min_amount', label: 'Threshold (TRY)', type: 'num' }, { key: 'is_active', label: 'Active', type: 'bool' }] },
];
export const MASTERS: MTable[] = L(MASTER_DEFS);
