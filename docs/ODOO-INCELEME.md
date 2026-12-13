# Ideas taken from another ERP (Odoo review, 10.12.2026)

Source: Odoo's public demo. Only the screens and the way of using them were studied; no code, images or text were taken.

| Screen studied | What we saw there | Decision for ImeceOS |
|---|---|---|
| Purchase list | "All / mine" counter boxes on top, vendor on-time delivery rate | Later. Status tabs and a KPI screen already exist |
| Order detail | Messages, notes and dated "activities" on a record | **Added:** My reminders (order, requisition, vendor, opportunity) |
| Warehouse overview | Waiting / late cards by operation type | Exists (warehouse overview, alert centre) |
| Reordering | Min / max, one-click order | Exists, in more detail (Minimum stock → MR) |
| Customer tracking (CRM) | Stage-by-stage board, stage totals, probability | **Added:** Tenders and business opportunities |
| Expenses | Submit → approve → pay flow, three totals | **Added:** Expenses |
| Accounting overview | Receivables, payables, bank cards | Later (payment list and cash flow exist) |
| Employees | Card view with photos | Later |
| Leave | Yearly calendar view, remaining-days counter | Later: calendar and leave balance would be useful |
| Helpdesk | Urgency and time (SLA) counters | Later |
| Planning | Resource × day chart, drag and drop | Later: valuable for machine and crew planning |
| Rental | Boxes for pick-up today / due back / late | Later (rental record and delay warning exist) |
| Payroll, recruitment, e-signature, manufacturing, sales, website | | Not taken: payroll and e-signature depend on legal rules; the others are not a construction company's core business |

## Second round: sub-screens

The main sub-screens of the apps installed in the demo were also opened (not every settings screen).

| Sub-screen studied | Decision |
|---|---|
| Vendor price list | **Added:** Price history (from approved orders, without extra data entry) |
| Leave balance report | **Added:** remaining annual leave in the employee list (no carry-over calculation) |
| Certificates (with validity dates) | **Added:** employee documents, warning 30 days before expiry |
| To-dos: Today / This week / Later columns | Later: useful as a view in the Tasks module |
| Period lock and audit trail in accounting | We have period and record history tables; the lock rule needs separate work |
| Opportunity forecast (by month) | Later |
| Helpdesk time target (SLA), canned replies | Later |
| Public holiday calendar | Later: needed to calculate leave days automatically |
| Barcode scanning | Later: scanning by phone is valuable for the warehouse |
| Project templates, resource plan, timesheets | Later |
| Knowledge base, calendar, subscriptions, signature | Not taken |
