import { L } from './tx';

export type MField = { key: string; label: string; type?: 'text' | 'num' | 'bool' | 'select' | 'multi' | 'image' | 'area'; options?: [string, string][]; required?: boolean; ref?: string; def?: boolean };
export type MTable = {
  key: string; table: string; title: string; desc: string; pk: string[]; fields: MField[]; order: string; group: string;
  audit?: boolean;                                 // show "updated by / updated date"
  sheet?: boolean;                                 // spreadsheet template download + upload
  files?: boolean;                                 // one attached file per row (upload / download)
  tree?: boolean;                                  // read-only hierarchy view (parent_code)
};

/** Where a select takes its choices from: table, columns, order, value column and label. */
export const REFS: Record<string, { table: string; cols: string; value: string; label: (r: any) => string }> = {
  material_groups: { table: 'material_groups', cols: 'code, name', value: 'code', label: (r) => `${r.code} · ${r.name}` },
  category_codes: { table: 'category_codes', cols: 'code, name', value: 'code', label: (r) => `${r.code} · ${r.name}` },
  units: { table: 'units', cols: 'code, name', value: 'code', label: (r) => `${r.code} · ${r.name}` },
  projects: { table: 'projects', cols: 'id, job_no, name', value: 'id', label: (r) => `${r.job_no} · ${r.name}` },
  job_numbers: { table: 'job_numbers', cols: 'id, job_no, alias', value: 'id', label: (r) => (r.alias ? `${r.job_no} · ${r.alias}` : r.job_no) },
  currencies: { table: 'currencies', cols: 'code, name', value: 'code', label: (r) => `${r.code} · ${r.name}` },
  invoice_addresses: { table: 'invoice_addresses', cols: 'id, title', value: 'id', label: (r) => r.title },
  po_types: { table: 'po_types', cols: 'id, po_type', value: 'id', label: (r) => r.po_type },
  people: { table: 'profiles', cols: 'id, first_name, last_name, email', value: 'id', label: (r) => [r.first_name, r.last_name].filter(Boolean).join(' ') || r.email },
};

export const ROLES = L<[string, string][]>([
  ['originator', 'Requisitioner'], ['cost_control', 'Cost control'], ['budget_owner', 'Budget owner (BLIO)'], ['materials_manager', 'Materials manager'],
  ['material_code_check', 'Material code check'], ['procurement_manager', 'Procurement manager'], ['buyer', 'Buyer'], ['project_manager', 'Project manager'],
  ['construction_manager', 'Construction manager'], ['general_manager', 'General manager'], ['warehouse_manager', 'Warehouse manager'], ['qc_manager', 'QA/QC manager'],
  ['hse_manager', 'HSE manager'], ['finance', 'Finance department'], ['design_quality', 'Design & quality'], ['logistics', 'Logistics'],
]);

export const MASTER_DEFS: MTable[] = [
  { key: 'stok', table: 'stock_codes', group: 'Material', title: 'Stock codes', desc: 'Material catalogue: group, unit, attributes. Choosing a stock code on a line fills the unit automatically; a closed code cannot be selected.', pk: ['code'], order: 'code', audit: true, sheet: true,
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'description', label: 'Item description', required: true }, { key: 'group_code', label: 'Material group', type: 'select', ref: 'material_groups' }, { key: 'unit', label: 'Unit', type: 'select', ref: 'units' }, { key: 'status', label: 'Status', type: 'select', options: [['draft', 'Draft (under check)'], ['approved', 'Approved'], ['closed', 'Closed']] }, { key: 'min_stock_qty', label: 'Min. stock qty', type: 'num' }, { key: 'size_info', label: 'Size' }, { key: 'color', label: 'Color' }, { key: 'supplier_part_no', label: 'Supplier part no.' }, { key: 'official_unit', label: 'Official unit', type: 'select', ref: 'units' }, { key: 'third_party_code', label: '3rd party stock code' }, { key: 'classification_1', label: 'Classification 1' }, { key: 'classification_2', label: 'Classification 2' }] },
  { key: 'grup', table: 'material_groups', group: 'Material', title: 'Material groups', desc: 'Group (brick) of the stock codes; linked to a category code.', pk: ['code'], order: 'code', audit: true,
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'category_code', label: 'Category', type: 'select', ref: 'category_codes' }] },
  { key: 'kategori', table: 'category_codes', group: 'Material', title: 'Category codes', desc: 'Procurement and reporting class (vendor market group). Vendor suggestions are made by this code.', pk: ['code'], order: 'code', audit: true,
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'owner', label: 'Category owner' }, { key: 'is_active', label: 'Active', type: 'bool' }, { key: 'parent_code', label: 'Parent code', type: 'select', ref: 'category_codes' }, { key: 'is_deleted', label: 'Is deleted', type: 'bool' }, { key: 'transaction_allowed', label: 'Transaction allowed', type: 'bool', def: true }] },
  { key: 'emtia', table: 'commodity_codes', group: 'Material', title: 'Commodity codes', desc: 'Code prepared by engineering; it goes into MR and PO numbers. Family: C civil, E electrical, M mechanical, U machinery, T temporary, S service.', pk: ['code'], order: 'code', audit: true, sheet: true,
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'family', label: 'Family' }, { key: 'is_active', label: 'Active', type: 'bool' }, { key: 'is_deleted', label: 'Is deleted', type: 'bool' }] },
  { key: 'birim', table: 'units', group: 'Material', title: 'Units', desc: 'Readable unit names, bilingual.', pk: ['code'], order: 'code', audit: true,
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Turkish', required: true }, { key: 'name_en', label: 'English' }, { key: 'description', label: 'Description' }] },
  { key: 'donusum', table: 'unit_conversions', group: 'Material', title: 'Unit conversions', desc: 'Conversion factor when the line unit differs from the stock code unit.', pk: ['from_unit', 'to_unit'], order: 'from_unit',
    fields: [{ key: 'from_unit', label: 'Source', type: 'select', ref: 'units', required: true }, { key: 'to_unit', label: 'Target', type: 'select', ref: 'units', required: true }, { key: 'factor', label: 'Factor', type: 'num', required: true }] },
  { key: 'bolum', table: 'divisions', group: 'Numbering', title: 'Divisions', desc: 'Second part of the MR/PO number.', pk: ['code'], order: 'code', audit: true,
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'country_code', label: 'Country code' }, { key: 'invoice_address_ids', label: 'Invoice addresses', type: 'multi', ref: 'invoice_addresses' }, { key: 'authorized_roles', label: 'Authorised roles', type: 'multi', options: ROLES }, { key: 'logo', label: 'Logo', type: 'image' }] },
  { key: 'maliyet', table: 'cost_codes', group: 'Cost', title: 'Cost codes', desc: 'Cost codes linked to a WPS node.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'wps_code', label: 'WPS' }] },
  { key: 'blio', table: 'budget_items', group: 'Cost', title: 'Budget items (BLIO)', desc: 'A requisition selects a BLIO; only cost codes linked to that BLIO can be chosen on its lines.', pk: ['code'], order: 'code',
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'project_id', label: 'Project', type: 'select', ref: 'projects' }] },
  { key: 'onay', table: 'approval_matrix', group: 'Authorisation', title: 'Approval matrix (DoA)', desc: 'Approval steps by document type; a step applies to documents above its amount threshold (TRY).', pk: ['id'], order: 'doc_type,step,min_amount',
    fields: [{ key: 'doc_type', label: 'Source document', type: 'select', options: [['mr', 'MR'], ['po', 'PO / SO / SC'], ['receipt', 'Goods receipt (MRR)']], required: true }, { key: 'step', label: 'Step', type: 'num', required: true }, { key: 'role_name', label: 'Role', type: 'select', options: ROLES, required: true }, { key: 'min_amount', label: 'Threshold (TRY)', type: 'num' }, { key: 'is_active', label: 'Active', type: 'bool' }] },
  { key: 'agac', table: 'category_codes', group: 'Material', title: 'Category code tree', desc: 'Category codes shown under their parent code. Edit the parent in Category codes.', pk: ['code'], order: 'code', audit: true, tree: true,
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Description', required: true }, { key: 'is_deleted', label: 'Is deleted', type: 'bool' }, { key: 'transaction_allowed', label: 'Transaction allowed', type: 'bool', def: true }] },
  { key: 'mtip', table: 'material_types', group: 'Material', title: 'Material types', desc: 'Common types have no project; project based types name the project.', pk: ['id'], order: 'name', audit: true,
    fields: [{ key: 'name', label: 'Name', required: true }, { key: 'project_id', label: 'Project', type: 'select', ref: 'projects' }] },
  { key: 'marka', table: 'equipment_brands', group: 'Material', title: 'Equipment brands', desc: 'Brand names offered for equipment spare parts.', pk: ['id'], order: 'name', audit: true,
    fields: [{ key: 'name', label: 'Name', required: true }] },
  { key: 'ulke', table: 'countries_cities', group: 'General', title: 'Countries & cities', desc: 'Countries and their cities.', pk: ['id'], order: 'country', audit: true,
    fields: [{ key: 'country', label: 'Country', required: true }, { key: 'city', label: 'City' }, { key: 'code', label: 'Code' }] },
  { key: 'para', table: 'currencies', group: 'General', title: 'Currencies', desc: 'Currencies used by the organisation.', pk: ['id'], order: 'code', audit: true,
    fields: [{ key: 'code', label: 'Currency code', required: true }, { key: 'name', label: 'Name', required: true }] },
  { key: 'sirket', table: 'companies', group: 'General', title: 'Companies', desc: 'Legal companies of the organisation (purchasing company).', pk: ['id'], order: 'name', audit: true,
    fields: [{ key: 'name', label: 'Name', required: true }, { key: 'code', label: 'Code' }] },
  { key: 'alici', table: 'buyers', group: 'General', title: 'Buyers', desc: 'Contact card of each buyer, printed on purchasing documents.', pk: ['id'], order: 'display_name', audit: true,
    fields: [{ key: 'user_id', label: 'Buyer name', type: 'select', ref: 'people', required: true }, { key: 'display_name', label: 'Display name' }, { key: 'phone', label: 'Phone' }, { key: 'fax', label: 'Fax' }, { key: 'email', label: 'Email' }, { key: 'company_title', label: 'Company title' }] },
  { key: 'fatura', table: 'invoice_addresses', group: 'General', title: 'Invoice addresses', desc: 'Addresses that invoices are sent to.', pk: ['id'], order: 'title', audit: true,
    fields: [{ key: 'title', label: 'Title', required: true }, { key: 'address', label: 'Address', type: 'area' }, { key: 'is_deleted', label: 'Is deleted', type: 'bool' }] },
  { key: 'refdeg', table: 'reference_variables', group: 'General', title: 'Reference variables', desc: 'Coded values shared by all projects.', pk: ['id'], order: 'group_code', audit: true,
    fields: [{ key: 'group_code', label: 'Group code', required: true }, { key: 'description', label: 'Description', required: true }] },
  { key: 'refproje', table: 'reference_project_variables', group: 'General', title: 'Reference project variables', desc: 'Coded values of one project.', pk: ['id'], order: 'group_code', audit: true,
    fields: [{ key: 'project_id', label: 'Project', type: 'select', ref: 'projects', required: true }, { key: 'group_code', label: 'Group code', required: true }, { key: 'description', label: 'Description', required: true }] },
  { key: 'isno', table: 'job_numbers', group: 'Numbering', title: 'Job numbers', desc: 'Job numbers of the projects. Each project starts with its own number as the default.', pk: ['id'], order: 'job_no', audit: true,
    fields: [{ key: 'job_no', label: 'Job #', required: true }, { key: 'project_id', label: 'Project', type: 'select', ref: 'projects' }, { key: 'alias', label: 'Alias' }, { key: 'description', label: 'Description' }, { key: 'currency', label: 'Currency', type: 'select', ref: 'currencies' }, { key: 'is_default', label: 'Is default?', type: 'bool' }, { key: 'for_procurement', label: 'Is for procurement', type: 'bool', def: true }, { key: 'for_tnl', label: 'Is for transport & logistics?', type: 'bool', def: true }] },
  { key: 'saha-bolum', table: 'sections', group: 'Numbering', title: 'Sections', desc: 'Sections of a job, chosen on warehouse transactions.', pk: ['id'], order: 'name', audit: true,
    fields: [{ key: 'name', label: 'Name', required: true }, { key: 'description', label: 'Description' }, { key: 'job_number_id', label: 'Job', type: 'select', ref: 'job_numbers' }] },
  { key: 'ambar', table: 'warehouses', group: 'Warehouse', title: 'Warehouses', desc: 'Warehouses; locations are added on the warehouse screen or by spreadsheet upload.', pk: ['id'], order: 'code', audit: true, sheet: true,
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'description', label: 'Description' }, { key: 'kind', label: 'Kind', type: 'select', options: [['closed', 'Closed warehouse'], ['open', 'Open yard'], ['container', 'Container'], ['central', 'Central warehouse']], required: true }, { key: 'project_id', label: 'Project', type: 'select', ref: 'projects' }, { key: 'include_in_stock_totals', label: 'Include in stock totals', type: 'bool', def: true }, { key: 'withdrawal_allowed', label: 'Withdrawal allowed', type: 'bool', def: true }, { key: 'is_active', label: 'Active', type: 'bool', def: true }] },
  { key: 'ambar-kisi', table: 'warehouse_transaction_users', group: 'Warehouse', title: 'Warehouse transaction users', desc: 'Names that can be given as requester or issuer on warehouse transactions.', pk: ['id'], order: 'alias', audit: true, sheet: true,
    fields: [{ key: 'alias', label: 'Alias', required: true }] },
  { key: 'maliyet-tip', table: 'fin_cost_types', group: 'Cost', title: 'Cost types', desc: 'Cost types of budget and order lines.', pk: ['code'], order: 'sort', audit: true,
    fields: [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'name_en', label: 'English name', required: true }, { key: 'description', label: 'Description' }, { key: 'sort', label: 'Order', type: 'num', required: true }] },
  { key: 'sablon', table: 'doc_templates', group: 'Documents', title: 'Templates', desc: 'Document templates; attach the file on its row.', pk: ['id'], order: 'name', audit: true, files: true,
    fields: [{ key: 'name', label: 'Name', required: true }, { key: 'description', label: 'Description' }, { key: 'document_type', label: 'Document type' }, { key: 'template_type', label: 'Template type' }, { key: 'group_code', label: 'Group code' }, { key: 'is_confidential', label: 'Is confidential', type: 'bool' }] },
  { key: 'sablon-grup', table: 'template_groups', group: 'Documents', title: 'Template groups', desc: 'Groups of templates.', pk: ['id'], order: 'name', audit: true,
    fields: [{ key: 'name', label: 'Name', required: true }, { key: 'template_type_group', label: 'Template type group' }, { key: 'template_type', label: 'Template type' }, { key: 'description', label: 'Description' }] },
  { key: 'form-sablon', table: 'form_templates', group: 'Documents', title: 'Dynamic form templates', desc: 'Form definitions by document type and MR / PO type.', pk: ['id'], order: 'name', audit: true,
    fields: [{ key: 'name', label: 'Name', required: true }, { key: 'project_id', label: 'Project', type: 'select', ref: 'projects' }, { key: 'document_type', label: 'Document type' }, { key: 'mr_po_type', label: 'MR / PO type' }, { key: 'is_active', label: 'Is active', type: 'bool', def: true }, { key: 'is_deleted', label: 'Is deleted', type: 'bool' }] },
  { key: 'mr-tip', table: 'mr_types', group: 'Procurement', title: 'MR types', desc: 'Requisition types.', pk: ['id'], order: 'mr_type', audit: true,
    fields: [{ key: 'mr_type', label: 'MR type', required: true }, { key: 'description', label: 'Description' }, { key: 'project_id', label: 'Project', type: 'select', ref: 'projects' }, { key: 'type_class', label: 'Type class' }, { key: 'has_equipment_link', label: 'Linked to equipment tracking', type: 'bool' }, { key: 'is_default', label: 'Is default?', type: 'bool' }, { key: 'default_po_type_id', label: 'Default PO type', type: 'select', ref: 'po_types' }, { key: 'is_deleted', label: 'Is deleted', type: 'bool' }] },
  { key: 'po-tip', table: 'po_types', group: 'Procurement', title: 'PO types', desc: 'Order types.', pk: ['id'], order: 'po_type', audit: true,
    fields: [{ key: 'po_type', label: 'PO type', required: true }, { key: 'description', label: 'Description' }, { key: 'project_id', label: 'Project', type: 'select', ref: 'projects' }, { key: 'type_class', label: 'Type class' }, { key: 'has_equipment_link', label: 'Linked to equipment tracking', type: 'bool' }, { key: 'delivery_creation_disabled', label: 'Delivery creation disabled', type: 'bool' }, { key: 'is_default', label: 'Is default?', type: 'bool' }, { key: 'is_urgent', label: 'Is urgent?', type: 'bool' }, { key: 'default_subject_type', label: 'Default subject type' }, { key: 'in_group_po', label: 'In group PO', type: 'bool' }, { key: 'material_main_po', label: 'Material main PO', type: 'bool' }, { key: 'is_deleted', label: 'Is deleted', type: 'bool' }] },
  { key: 'muhasebe', table: 'accounting_export_settings', group: 'Cost', title: 'Accounting export settings', desc: 'Per project switches of the accounting export. Only the settings are stored; nothing is sent.', pk: ['id'], order: 'project_id', audit: true,
    fields: [{ key: 'project_id', label: 'Project', type: 'select', ref: 'projects', required: true }, { key: 'export_enabled', label: 'Export enabled', type: 'bool' }, { key: 'use_division_mapping', label: 'Use division mapping', type: 'bool' }, { key: 'use_po_company', label: 'Use PO company', type: 'bool' }] },
];
export const MASTERS: MTable[] = L(MASTER_DEFS);
