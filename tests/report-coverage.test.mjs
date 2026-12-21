// The report centre: every sample sheet and screen header is a column of its report, and every report
// column exists in its view. Also the organisation wall and the price lock of the views.
import './load.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { freshDb } from './db.mjs';

const { REPORT_GRIDS, DESIGN_GRID } = await import('../src/lib/report-defs.ts');

const approvals = (no, title, date) => `${no} | ${title} | Status | ${date} | ROS Date | Priority | IsApproved | Role Name | Approved By | Behalf Of | Approved On`;
const containers = 'Project Code | SCN | Consignment Number | Voyage | ContainerNo | Content | ATA Port | Vehicle Info | Means of Transport | Container Type | Allowance (days) | Container Status | Export Date | ATD | ATA Jobsite | Shipment Type';
const shipments = 'Project Code | SCN | Consignment # | Vehicle Info | Voyage | SCN Date | PO # | Description | Vendor | Contract Split | Incoterms | Origin Country | Means of Transport | Gross W. | Gross W. Unit | ETD | ATD | ETA Port | ATA Port | ETA | ATA | Package Numbers | Container Numbers | Shipment Type | From | To';
const locations = 'Warehouse | Location | Expr.Date | Lot # | Stock Code | Classification #1 | Classification #2 | Item Description | Resrv.# | Reserve Qty. | Rec. Qty. | In.Transfer Qty. | Out.Transfer Qty.';
const locTail = 'PO # | Material Type | PO Item # | PO Qty | PO Unit | Unit Price | Total Price | InStock Tot. Price';
const uncompleted = 'Vendor | Resrv.# | Item # | Vendor | Buyer | Description | Balance | Currency | Total Amount | Tot. Rec. Amount | PO Qty | Received Qty. | Phys. UoM | Official Rec. Qty. | Off. UoM | Unit Price | PO # | PO Status | PO Date | Material Type | Classification #1 | Classification #2 | Subdivision';
const inquiry = 'Project Code | Originator | B.L.I.O. | MR # | MR # | Status | No | MR Date | ROS Date | Remarks | Title | Buyer Name | PO # | PO Date | Vendor | PO Line Item # | Stock Code | Cost Code | Description | MR Qty | MR UoM | PO Qty | PO UoM | Received Qty. | Iss.Qty. | Stck.Qty | Rsrv. UoM | Official Rec. Qty. | Official Issued Qty | Official Stock Qty | Off. UoM | Is Blocked?';

const SHEETS = {
  rp_cost_all: 'Project Code | Name | Description | Total Cost | Currency Code',
  rp_cost_approved: 'Project Code | Name | Description | Total Cost | Currency Code',
  rp_cost_open: 'Project Code | Name | Description | Total Cost | Currency Code',
  rp_mr_approvals: approvals('MR #', 'Title', 'MR Date'),
  rp_mr_pending: 'MR # | MR Title | MR Date | ROS Date | Priority | Pending On | Duration (Days)',
  rp_mr_without_rfq: 'MR # | MR # | Item # | RevNo | Quantity | In PO Quantity | Unit | MR Originator | B.L.I.O. | Buyer | Title | MR Status | Opening Date | Status Change Date | Description | RFQ # | RFQ Status | Opening Date',
  rp_mr_flow: 'MR # | PO # | Title | MR Date | Originator | Buyer | PO Date | Means of Transport | ETD | ATD | ROS Date | Remarks | MR Closure Date | PO Closure Date',
  rp_mr_inquiry: inquiry,
  rp_wh_mr_inquiry: inquiry,
  rp_mr_originators: 'Originator | BLIO | MR # | MR # | Item # | Material Type | Description | Project Code | Buyer | Qty | Unit | Notes | ROS Date',
  rp_mr_without_po: 'MR # | MR # | Originator | Title | Status | Item Notes | Opening Date | Approved Date | Remarks | BLIO User | Item # | Buyer | Description | Quantity | Unit | PO Quantity | Remaining Quantity | Estimated Unit Price | Curr. | ROS Date | Stock Code | Subdivision | Cost Code | Material Type | Tag',
  rp_po_approvals: approvals('PO #', 'PO Title', 'PO Date'),
  rp_po_buyout_data: 'PO # | PO Date | PO Title | Cost Code | Cost Code Description | CC Amount ($) | Vendor | Street Address | State/Province | Zip Code | City | Country | Note 1 | Note 2 | Is Closed',
  rp_po_approval_pending: 'PO # | PO Title | PO Date | ROS Date | Priority | Pending On | Duration (Days)',
  rp_po_item_warehouse: 'Project Code | Resrv.# | MR # | MR # | MR Item # | PO # | PO Title | PO Date | PO Item # | PO Item Description | PO Cost Code | Stock Code | PO LI Drawing No | PO LI ROS Date | Material Type Name | Supp. Part No | Initial Supply Duration | Current Supply Duration | MR Qty. | MR UoM | PO Quantity | PO Unit | Size | Reserve Qty. | Rcpt. Qty. | Iss.Qty. | InStock Qty. | Ret. Qty. | Phys. UoM | Official Q-ty | Official Rec. Qty. | Official Issued Qty | Off. InStock Q-ty | Off. UoM | Unsatisfactory | Over | Short | Damaged',
  rp_po_sc: 'MRs | PO # | Approved Date | PO Title | Vendor | Curr. | PO Item Tot. Amount | Grand Total | PO Date | Payment Amount | Payment Date',
  rp_po_item_buyout: 'PO # | Project | Cost Code | PO Date | Vendor | Item # | Item Desc. | Qty | Unit | Unit Price | Orig. Amount | Curr. | Ex. Rate | Amount In (USD) | Originator | PO Status',
  rp_po_priced: 'Stock Code | PO # | PO Type | PO Type Class | PO Title | PO Date | Vendor | Status | Manufacturer | Buyer | PO Cost Code | Item # | PO Item Description | Stock Status | Transportation Method | MR Qty. | MR UoM | MR Est. Curr. | MR Est. Tot. Price | Category Code | Category Code Name | Qty | PO Unit | Received Qty. | Phys. UoM | Official Rec. Qty. | Official Unit | Curr. | Unit Price | Total Price | VAT % | VAT Total | Total Price (With VAT) | Tot. Inv. Qty. | Tot. Inv. Price | Invoice Currency | Schedule-B',
  rp_po_log: 'PO # | PO ETD | ROS Date | SCN | Voyage # | Item Desc. | Vendor | Line Item # | Unit Price | Curr. | Unit | PO Quantity | Line Item Total PO Value | Shipped Ratio | Shipped Total Amount | PO Originator | Cost Code | MR # | Shipped Quantity | Total Shipped Qty | Qty Balance | Shipped Amount | PO Title | Origin Country | Origin City | Means of Transport | Vehicle | ETD | ATD | ETA Port | ATA Port | ETA Jobsite | ATA Jobsite | ATA | Remarks | IMP No | ContainerNo | Container Content | Container Weight | Container ATA Port | Container Allowance | Container Type | Container Size | Container Export Date | Container Status',
  rp_po_short: 'PO # | RevNo | Release No | B.L.I.O. | PO Date | PO Title | Vendor | Vendor Country | PO Status | PO Amount | Grand Total | PO Curr. | PO Amount In Proj.Curr. | Grand Total In Proj.Curr. | Proj. Curr. | Rec. %',
  rp_po_reserve_priced: 'Reserve | Stock Code | Material Type | Classification #1 | Classification #2 | Desc. | PO # | PO Title | PO Date | PO Cost Code | PO Item # | Vendor | Manufacturer | MR Qty. | MR UoM | PO Qty | PO UoM | Reserve Qty. | Received Qty. | Iss.Qty. | Ret. Qty. | InStock Qty. | Rsrv. UoM | Official Q-ty | Official Rec. Qty. | Official Issued Qty | Off. Returned Qty. | Official Stock Qty | Off. UoM | Curr. | Unit Price | Resrv. Amnt. | Received Amnt. | Issued Amount | Stock Amount',
  rp_po_spool: 'PO # | Supp. Part No | PO Item Description | System Code (Paint Code) | Type | Material | PO Quantity | PO Item UoM | Tag # | Drawing # | Voyage # | SCN | Pack Item # | Pack Item Quantity | Pack Item UoM | Pack Item Desc. | Manufacturer | Tag | Drawing # | W.Coeff. | Size | Size #2 | Group Info | Ref #1 | Ref #2 | Ref #3 | Ref #4 | ETA | ATA',
  rp_po_commitment_summary: 'Division | Material Permanency | Status | Def. Curr. | POTotal | POGrand Total',
  rp_po_commitment: 'Vendor Name | PONo | Rel. | Opening Date | Status | Material Permenancy | PO Total | PO Grand Total | PO Currency | Received Total | Reserve Currency | City | Country',
  rp_po_uncompleted: uncompleted,
  rp_wh_uncompleted: uncompleted,
  rp_rfq_tracking: 'RFQ # | RFQ # | Title | Status | Status Change Date | Competitive RFQ | Opening Date | Originator | EAuction No | Bid Due Date | Invited | Bidders | Success % | First/Second Ratio % | In PO Percentage %',
  rp_ship_containers: containers,
  rp_ship_site_containers: containers,
  rp_ship_at_port: shipments,
  rp_ship_at_site: shipments,
  rp_ship_on_way: shipments,
  rp_ship_ready: shipments,
  rp_ship_ratio: 'PO NO | Project Code | PO ETD | Vendor | PO Title | Shipped Ratio (USD) % | Originator | PO Closure Date | PO Amount | Original Currency',
  rp_ship_statistics: 'ReadyToShip | OnTheWay | AtThePort | AtTheSite | ProjectID | ProjectCode',
  rp_ship_po_priced: 'PO # | SCN | Voyage # | ContainerNo | Item Desc. | Project Code | Vendor | Schedule-B | ECCN-xxx | Item # | Unit Price | Currency Code | UoM | PO Qty | Shipped Quantity | Item Amount | SCN Qty | Buyer | PO Title | SCN Remarks',
  rp_ship_total: 'Container | SCN | Description | Vendor | Total SCN Value | Curr. | Vehicle | Waybill Number | Project Code',
  rp_ship_scn: 'Project | PO # | PO Rev. No | PO ETD | PO ROS | SCN | Item Description | Vendor | Voyage # | Line Item # | Unit Price | Currency | Unit | PO Qty | PO Total Amount | Shipped Ratio | Shipped Total Amount | Cost Code | MR # | MR # | MR Rev No | Shipped Quantity | Qty Balance | Shipped Amount | PO Title | Origin Country | Origin City | Means of Trn. | Vehicle | ETD | ATD | ETA Port | ATA Port | ETA Jobsite | ATA Jobsite | Remarks',
  rp_wh_delivery: 'Receive Date | MR No. | PO No. | MR Date | PO Date | Receipt  No | Reserve ID | Material Type | Classification #1 | Classification #2 | Description | MR Qty | MR UoM | Reserve Qty. | Tot.Rec.Qty | Received Qty. | UnRecv. Q-ty | UoM | Resrv. Off.  Q-ty | Off. Tot. Rec. Qty. | Official Rec. Qty. | Off. UnRecv. Q-ty | Off. UoM | Project Code | Stock Code | Cost Code | Currency | Unit Price | Total Amount | Buyer | MR Originator | Title | Remarks | B.L.I.O. | Manufacturer | Delivery Note | Invoice # | Supplier | Section | Receipt Note | Receipt Item Note | POLine ID | Received By | Location | Warehouse Name',
  rp_wh_vendor_return: 'Vendor Return # | Return Date | Returned By | Reserve No. | PO # | Item Description | Vendor Name | Material Code | Notes | Q-ty | UoM | Off. Q-ty | Off. UoM',
  rp_wh_location_priced: `${locations} | In.Total Qty. | Withdrawn Qty. | Rsrv.InStock Qty. | Rsrv. UoM | Off. Res. Qty. | Official Rec. Qty. | Off.In.Transfer Qty. | Off.Out.Transfer Qty. | Off.In.Total Qty. | Off.Withdrawn Qty. | Off. Res. InStock Qty. | Off.Rsrv.UoM | ${locTail} | Unit Price Def. Curr. | Total Price Def. Curr. | InStock Tot. Price Def. Curr. | Curr. | PO Cost Code | Supp. Part No`,
  rp_wh_location_independent: `${locations} | Withdrawn Qty. | Rsrv.InStock Qty. | Rsrv. UoM | Off. Res. Qty. | Official Rec. Qty. | Off.In.Transfer Qty. | Off.Out.Transfer Qty. | Off.Withdrawn Qty. | Off. Res. InStock Qty. | Off.Rsrv.UoM | ${locTail} | Unit Price(USD) | Total Price (USD) | InStock Tot. Price (USD) | Curr. | PO Cost Code | Supp. Part No`,
  rp_wh_flow: 'Stock Code | MR # | Originator | B.L.I.O. | Reserve ID | Description | PO # | PO Date | Vendor | Cost Code | MR Qty. | MR UoM | PO Qty | PO UoM | Transaction Type | Transaction Nr. | Transaction Date | Done By | Requested By | Phys. Trans. Qty. | Phys. UoM | Off. Trans. Qty #1 | Off. UoM #1 | Unit Price | Curr. | Transaction Amount | Total Amount',
  rp_wh_mr_based: 'MR # | MR # | MR Item # | MR Date | Remarks | Title | MR Item Desc. | PO # | PO Item # | PO Title | PO Item Description | PO Qty | PO UoM | PO Unit Price | PO Tot. Price | PO Curr. | Vendor | PO Remarks | Last Payment Date | % Payment | To Be Inv. Qty. | To Be Rec. Qty. | To Be Rec. Tot. Amount | Invoice # | Received Qty. | With. Qty. | Reserve Unit | InStock Qty. | Warehouse | Location | Buyer | MR Originator | Material Type',
  rp_wh_transfer: 'Trans.# | Transfered By | Trans.Date | Notes | Project | From Warehouse | From Location | From Expr.Date | From Lot # | Project | To Warehouse | To Location | To Expr.Date | To Lot # | Description | Quantity | In Stock | In Debit Qty. | UoM | Item Notes | Stock Code',
  rp_wh_slow: 'Warehouse Name | Total Amount | Currency Code',
  rp_wh_debit: 'Reserve | No | Date | Requested By | Notes | Serial# | Description | Stock Code | Issued By | Classification #1 | Classification #2 | With. Qty. | Ret. Qty. | Rem. Qty. | UoM | Off. Withdr. Q-ty | Off. Returned Qty. | Off. Remaining  Q-ty. | Off.Unit Alias | Unit Price | Curr.',
  rp_wh_expiry: 'Resrv.# | PO # | MR Originator | MR B.L.I.O. | Stock Code | Description | Vendor | InStock Qty. | Curr. Debit Qty. | UoM | Unit Price | Stock Amount | Debit Amount | Curr. | Expr.Date | Lot # | Warehouse | Location',
  rp_wh_shelf_life: 'Resrv. ID | Desc. | Manufacturer | Vendor | Lot # | Expr. Date | Rsrv.Rec.Qty. | InStock Qty. | Unit | Rec. Del. Note | Receipt Date | Receipt Invoice No | Res. Unit Price | Total Price | Res. Unit Price In USD | Res. Total Unit Price In USD | PO # | Wh.Name | Wh.Lct. | Rem. Days to Expr.',
  rp_wh_withdrawals: 'Withdrawal # | With. Date | Requested By | Issued By | Work Order# | Lot # | Equipment # | Desc. | Stock Code | Classification #1 | Classification #2 | Serial# | Notes | Section | With. Qty. | Official Q-ty | Off. UoM | Unit Price | Currency Code | Total Price | Unit Price(Def. Curr.) | Total Price(Def. Curr.)',
  // screens
  rp_ba_with_mr: '# | BA # | MR # | Description | Vendor Name | Quantity | Unit Price | Curr.',
  rp_ba_without_mr: '# | BA # | Vendor Name | Description | Quantity | Unit Price | Unit | Curr. | Brand | Model',
  rp_po_receipts: 'Project Code | PO Identifier | PO Item # | PO Item Description | Receipt Date | Delivery Note No | Rcpt. Qty | Rsrv. UoM | Official qty | Off. UoM',
  rp_wh_general: 'Stock Code | Project Code | Description | Tot.Rec.Qty | Iss.Qty. | Stck.Qty | Rsrv. UoM | Off. Tot. Rec. Qty. | Official Issued Qty | Official Stock Qty | Off.Rsrv.UoM | Official Unit 2 Alias',
  rp_wh_general_priced: 'Stock Code | Project Code | Description | Tot.Rec. | Iss.Qty. | Stck.Qty | Rsrv. UoM | Tot. Rec. Amount | Issued Amount | Stock Amount | Currency Code',
  rp_wh_stock_card: 'Project | Stock Code | Description | Unit | Groups | Size | Color | UpdateBy | Update Date',
  rp_wh_below_min: 'Reserve ID | Stock Code | Project Code | Description | Rec. Qty. | Qty | UoM | Withdrawn Qty. | InStock Qty. | Official Rec. Qty. | Official Q-ty | Off. UoM | Off. Withdr. Qty | Off. InStock Q-ty | Min. Stock Qty. | B.L.I.O.',
  rp_wh_min: 'Reserve ID | Project Code | Stock Code | Description | Off.MinStockQty | Off. UoM | Off. InStock Q-ty | Phys. In Stock Qty | Phys. UoM | Warehouse | Location',
  rp_wh_vendor_stock: 'Vendor Name | Project Code | Stock Code | Description | PO Qty | PO Unit | PO Rec. Qty. | Dir. Rec. Qty. | Tot.Rec.Qty | Iss.Qty. | Stck.Qty | Rsrv. UoM | Off. Tot. Rec. Qty. | Official Issued Qty | Official Stock Qty | Off.Rsrv.UoM',
  rp_wh_undelivered: 'Vendor Name | Stock Code | Description | PO Qty | PO Unit | Received Qty. | Iss.Qty. | Stck.Qty | Rsrv. UoM | Off. Tot. Rec. Qty. | Official Issued Qty | Off. InStock Q-ty | Off.Rsrv.UoM',
  rp_wh_group_totals: 'Group Code | Group Name | Inventory Quantity | Inventory Unit | Rec. Qty. | With. Qty. | Stock Quantity',
  rp_rfq_bid: 'RFQ NO | Item # | Description | Vendor Name | Qty | Unit | Currency Code | Start Price | End Price',
  rp_rfq_vendor_suggest: 'Category Code | Category Description | Vendor Name | Vendor ID | Country | City Name | Avg Rating',
};

const norm = (s) => s.replace(/\s+/g, ' ').trim();

for (const [key, sheet] of Object.entries(SHEETS)) {
  test(`${key}: every sheet column, in the same order`, () => {
    const labels = REPORT_GRIDS[key].columns.map((c) => norm(c.label));
    let at = 0;
    for (const h of sheet.split(' | ').map(norm)) {
      const i = labels.indexOf(h, at);
      assert.ok(i >= 0, `missing or out of order: ${h}`);
      at = i + 1;
    }
  });
}

const db = await freshDb();

test('every report column, sort, filter and link field exists in its view with a matching type', async () => {
  const types = {};
  for (const r of (await db.query(`select table_name t, column_name c, data_type d from information_schema.columns where table_schema='public' and table_name like 'rp\\_%'`)).rows) (types[r.t] ??= {})[r.c] = r.d;
  const fits = { num: /numeric|int|double/, date: /date|timestamp/, bool: /boolean/, text: /text|char|uuid/, select: /text|char/ };
  for (const g of [...Object.values(REPORT_GRIDS), DESIGN_GRID]) {
    const view = types[g.source];
    assert.ok(view?.id, `${g.source} needs a view with an id`);
    assert.equal(new Set(g.columns.map((c) => c.key)).size, g.columns.length, `${g.key} has a column twice`);
    for (const c of g.columns) assert.match(view[c.key] ?? 'missing', fits[c.type ?? 'text'], `${g.key}.${c.key}`);
    for (const k of [g.defaultSort, ...Object.keys(g.base ?? {}), ...g.columns.flatMap((c) => Array.from((c.href ?? '').matchAll(/\{(\w+)\}/g), (m) => m[1]))]) assert.ok(view[k], `${g.key} uses ${k}`);
  }
  for (const v of new Set(Object.values(REPORT_GRIDS).map((g) => g.source))) await db.query(`select * from ${v} limit 1`);
});

test('the views read with the rights of the reader', async () => {
  const open = (await db.query(`select c.relname from pg_class c where c.relkind='v' and c.relname like 'rp\\_%' and not coalesce(c.reloptions::text,'') like '%security_invoker=true%'`)).rows;
  assert.deepEqual(open, []);
});

const raw = async (sql, params) => (await db.query(sql, params)).rows;
async function user(name, role) {
  const [u] = await raw(`insert into auth.users(email) values ($1) returning id`, [`${name}@example.com`]);
  await raw(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [u.id, `${name}@example.com`, role]);
  return u.id;
}
const as = async (uid, sql, params) => {
  await db.exec(`set test.uid = '${uid}'; set role authenticated;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec(`reset role; reset test.uid;`); }
};
const admin = await user('rep-admin', 'admin');
const [{ org_id: org }] = await raw(`select org_id from org_members where user_id=$1`, [admin]);
const mate = await user('rep-mate', 'user');
await as(admin, `select add_member_by_email($1, $2)`, [org, 'rep-mate@example.com']).catch(() => {});

test('reports keep the price lock and the organisation wall', async () => {
  const [{ id: project }] = await as(admin, `insert into projects(job_no, name) values ('R-1','Report project') returning id`);
  const [{ id: po }] = await as(admin, `insert into po(project_id, number, title, currency) values ($1,'PO-R1','Sample order','TRY') returning id`, [project]);
  await as(admin, `insert into po_lines(po_id, item_no, description, qty, unit, unit_price, cost_code) values ($1,1,'Sample item',2,'EA',50,'CC-1')`, [po]);
  const read = (uid) => as(uid, `select unit_price::float p, total_price::float t from rp_po_line where po_id=$1`, [po]);
  assert.deepEqual(await read(admin), [{ p: 50, t: 100 }]);
  const [{ id: member }] = await raw(`select id from org_members where user_id=$1 and org_id=$2`, [mate, org]);
  await as(admin, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,'procurement.po_line.unit_price.view','deny','t')`, [org, member]);
  assert.deepEqual(await read(mate), [{ p: null, t: null }]);
  const stranger = await user('rep-stranger', 'user');
  await raw(`delete from org_members where user_id=$1`, [stranger]);
  assert.deepEqual(await read(stranger), []);
  assert.equal((await as(stranger, `select * from rp_cost_code_all`)).length, 0);
});

test('templates: one default, only the creator changes who may edit, hidden from outsiders', async () => {
  const add = (label) => as(admin, `insert into rfq_report_templates(label, is_default) values ($1, true) returning id`, [label]);
  await add('First');
  const [{ id }] = await add('Second');
  assert.equal((await raw(`select count(*)::int n from rfq_report_templates where is_default`))[0].n, 1);
  assert.equal((await as(mate, `update rfq_report_templates set label='Mine' where id=$1 returning id`, [id])).length, 0, 'not editable');
  await as(admin, `update rfq_report_templates set allow_editing=true where id=$1`, [id]);
  assert.equal((await as(mate, `update rfq_report_templates set label='Mine' where id=$1 returning id`, [id])).length, 1);
  await assert.rejects(as(mate, `update rfq_report_templates set allow_editing=false where id=$1`, [id]), /Only the creator|row-level security/);
  const outsider = await user('rep-outsider', 'user');
  await raw(`delete from org_members where user_id=$1`, [outsider]);
  assert.equal((await as(outsider, `select * from rfq_report_templates`)).length, 0);
});
