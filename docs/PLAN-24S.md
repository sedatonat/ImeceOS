# ImeceOS · 24-hour plan (12.12.2026 - Saturday)

Goal: close the gaps. Not as heavy as SAP, comfortable to use, but complete.

## Review panel 1

Six seats worked by reading the code. The seats are role play; each applied the method of the ECC skills in `! Skill Set`.

| Seat | Skills used | Most important finding |
|---|---|---|
| Finance and regulation | finance-billing-ops, api-connector-builder, hexagonal-architecture, product-capability | No double-entry accounting, current accounts, bank, payroll or e-documents at all |
| Supply chain | inventory-demand-planning, logistics-exception-management, customs-trade-compliance, carrier-relationship-management, returns-reverse-logistics | Quotation total calculated wrongly; unapproved goods receipt shows in stock; stock count does not correct stock |
| Project and site | project-flow-ops, production-scheduling, quality-nonconformance, master-agreement-generator | No work schedule or physical progress; NCR decision, variation time and permit-risk link missing |
| HR, IT, admin, KVKK (data protection) | product-capability, workspace-surface-audit, unified-notifications-ops | No leave entitlement or holiday calculation; KVKK consent not stored; on leaving, assigned assets and account are not linked |
| Ease of use | click-path-audit, make-interfaces-feel-better, frontend-a11y, i18n-sync, impeccable | Form is wiped on error; no success message; Save hidden on phones; 33 fields on the MR |
| Security and operations | security-review, postgres-patterns, database-migrations, production-audit, module-governance | Self-approval hole; shared counters; e-mail spoofing; setup script does not include 0048–0051 |

## Decisions (project owner, 12.12.2026)

- Development happens in the **ImeceOS** repository. SOPS008XA gets urgent fixes only.
- The plan is written and **applied without asking**. It is applied to the test database and pushed to GitHub.
- Accounting, payroll, SGK (social security), e-invoice: **full integration**.

Decisions on the questions raised by the panel:

- Accounting lives inside ImeceOS, a **simple** double-entry ledger (Turkish Uniform Chart of Accounts, "Tekdüzen"). Journal export to an external program also stays available.
- The work schedule in the ERP is **simple**: WBS, activity, dependency, Gantt, progress. Import from P6 / MS Project separately.
- Duplicate records: the old document register and old meeting actions close into the new records; old data is not deleted.
- Arabic remains in the code; it is removed (decision: no Arabic / RTL).
- "Live database": ImeceOS's database is Kalamış. The SOPS008XA live database has a different schema, so ImeceOS migrations are not applied there.

## Blocks

| Block | Time | Work | Migration |
|---|---|---|---|
| 0 · Groundwork | 1 h | Bring Kalamış to 0051; setup script up to 0051; migration record table | — |
| 1 · Security | 3 h | Self-approval hole; `stock_docs` status protection; line lock on approved POs; per-organisation counters and MR/PO number counter; e-mail spoofing; CSV formulas; cron key; security headers; field lock on leave records | 0052 |
| 2 · Supply accuracy | 3 h | Quotation total; draft receipts not visible in stock; 3-way match (approved receipt, returns deducted, creator ≠ approver); movement for stock count differences; in-transit and open orders counted in minimum stock | 0053 |
| 3 · Usability | 3 h | Form kept on error, readable message instead of raw error; common success banner; Save visible on phones; simpler MR; confirm dialog for irreversible actions; receipt attachment on expenses; Arabic removed | — |
| 4 · Accounting core | 5 h | Uniform chart of accounts, fiscal period; journal and debit = credit rule; automatic entries for invoice, progress payment, payment, collection; general ledger, trial balance, balance sheet, income statement; account cards and statements; bank/cash; sales invoice; period lock on all financial tables | 0054 |
| 5 · E-document and payroll | 4 h | Provider-independent e-document layer, test provider, send queue, UBL-TR e-invoice/e-archive XML, status tracking; dated payroll parameters, gross-to-net engine, payroll period; SGK hire/termination and APHB (monthly premium and service declaration) file; TCMB (central bank) rate | 0055 |
| 6 · Project and site | 3 h | Work schedule (WBS, activity, dependency, Gantt, progress, programme S-curve); NCR decision and effectiveness check; notice period and time extension on variations; risk assessment required for work permits, and closing; LTIFR/TRIR | 0056 |
| 7 · HR and KVKK | 2 h | Public holiday calendar, working day calculation, statutory leave entitlement and balance; leave approval on the "Today" screen; KVKK consent record and personal data read log; assigned assets linked to employees; return list and account suspension on leaving | 0057 |
| 8 · Close-out | — | Menu, tests, build, apply to Kalamış, push to GitHub, the result section of this document | — |

Blocks 1–7 run at the same time, in separate files; each block takes its own migration number and its own test file. The menu (`src/lib/apps.ts`) and setup script are updated at the end by one hand.

## Result (12.12.2026)

Blocks 0–8 are done. 142 of 142 tests pass, type check and build are clean. Migrations 0052–0059.

| Block | Status | New screens |
|---|---|---|
| 0 Groundwork | Done: setup scripts generated by `kurulum/olustur.mjs`, `ops.schema_versions`, CI, `docs/YEDEK.md` | — |
| 1 Security | 11/11 (the remaining parts of e-mail, CSV and audit trail finished at close-out) | — |
| 2 Supply | 6/6 | Stock count approval, In transit / On requisition in minimum stock |
| 3 Usability | 12/12 (no success banner on warehouse screens) | Form retention, success banner, confirm dialog, ⌘K record search |
| 4 Accounting | 10/10 | `/app/accounting/*` |
| 5 E-document, payroll | 12/12, with the test provider | `/app/edoc`, `/app/payroll/*` |
| 6 Project, site | 8/8 | `/app/planning`, `/app/site/permits/risk`, `/app/projects/[id]` |
| 7 HR, KVKK | 12/12 | `/app/hr/holidays`, `/admin/data-protection` |

### To be verified

- Payroll parameters (2025–2026 minimum wage, income tax brackets, SGK ceiling, severance ceiling): "sample, to be verified".
- Religious holiday dates (2026–2027) and KVKK retention periods.
- SGK file format: compare with SGK's current bulk upload template.
- Saturday is a working day by default (change in HR › Public holidays).
- Whoever calculates a payroll cannot approve it; a company with a single payroll officer needs a second person.

### Remaining small items (12.12.2026, closed)

- Minimum stock: a draft MR is opened every morning for approved rules marked "Automatic MR" (`/api/cron/minstock`); the alert centre uses the same calculation.
- The payment screen has a bank / cash selection.
- The old "Collected" button on client progress payments is gone; the path is sales invoice + Accounting › Collections.
- Year-end closing entry: Accounting › Periods › "Closing entry" (0061). Classes 6 and 7 → accounts 590 / 591.
- KVKK consent is recorded at sign-up time for Google / Apple registrations.
- Approvers are notified when an expense is opened, and the requester when it is decided.
- Warehouse document screens have the success banner.
- Muted text is at least 4.5:1 in all themes.
- CSP is enforced (`next.config.js`). It was tried in a browser on 410 pages, one of every page type, without a violation. A page that needs a new outside address (script, map, picture server) must add it to the policy first and be opened in a browser.

## Left out (does not fit in 24 hours)

- Connection to a real e-invoice integrator: needs a provider contract, API key and fiscal seal. The layer is ready and tested with the test provider.
- Submission to SGK by web service: needs the workplace user code and password. The file is produced and uploaded by hand.
- E-ledger (certificates), fixed assets and depreciation, cheque and note portfolio.
- Offline record queue (about 40 hours).
- Fully English interface (about 24 hours).
- Per-person timesheets, recruitment, performance, camp-meals-shuttle, vendor portal, quantity take-off, lot/heat and reservation, vendor scorecard.
- 406 unindexed foreign keys and RLS performance fixes.
