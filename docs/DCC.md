# SOPS008XA · DCC (Document Control Centre)

The document control centre: the project's **official point for correspondence, announcements and document distribution**. Model: Oracle Aconex (Mail, Document Register, Transmittal, Workflows, Supplier Documents) + Trimble Viewpoint For Projects (CDE, approval flows, distribution). The old single-table "document register (DCC)" was replaced by this module; old rows are carried over by `0022_dcc.sql`.

## Decisions
| ID | Decision |
|---|---|
| D-01 | The Aconex + Trimble model is adopted. Module name **DCC**, address `/app/dcc` (English path, G-07). |
| D-02 | **Multi-company CDE**: client, consultant, subcontractor and supplier sign in with their own users. Each company has its own document register and mailbox; another company sees a document only **when it is sent by transmittal**. A user not linked to any company is in the **main company**. Visibility is enforced in the database (RLS). |
| D-03 | Mail types (11): TRN transmittal · RFI request for information · TQ technical query · SI site instruction · LET formal letter · NOT announcement · MOM minutes of meeting · VOR variation request · SUB submittal for approval · RES response · GEN general. The type suggests whether a response is expected and by when. |
| D-04 | Responses are tracked per recipient (Aconex logic): for To recipients awaiting / late / answered; for Cc read / unread. A reply marked "this is the response to the parent mail" closes the thread. The sending company can close it by hand. |
| D-05 | Numbering: mail `COMPANY-TYPE-000001`, document `JOBNO-DISCIPLINE-TYPE-0001`, workflow `COMPANY-WF-000001`. Counter per project + company + type, safe under concurrency (`dc_next`). |
| D-06 | One row per document in the register, with the current revision. A file uploaded with the same no. is a new revision; same no. + same rev is a new **version** (rev 01.2). The old revision becomes "superseded". Revision states: WIP · current · superseded · cancelled. |
| D-07 | Issue purpose IFR / IFA / IFC / IFI / IFT / AB; review code A / B / C / D. A code C document is not used on site. |
| D-08 | **Distribution trail**: which revision went to which company with which transmittal is kept; companies still on an old revision are sent the current one in one click. |
| D-09 | **Distribution matrix**: discipline × type → company / person, Action (To) / Information (Cc). Suggests recipients when a transmittal is prepared. |
| D-10 | **Review workflow**: at most 4 steps; in each step a person / team / company; "everyone decides" or "first decision is enough"; number of days. A different code can be given per document. Result = the worst code of the last step (C > B > A). Comment sheet (CRS): comment → originator's reply → close, CSV. Can be saved as a template. |
| D-11 | **Supplier documents (VDRL)**: the existing `vdr_items` is extended and linked to the PO. When the supplier uploads, it is submitted to the main company by automatic transmittal; when review ends, the result code and documents return to the supplier by automatic transmittal; on C a revised submission is made and the submission count goes up. The standard 7-item list is added in one click. |
| D-12 | **Announcement**: type NOT, option "to all companies in the project", pinned to the board (in the DCC summary) until its end date. |

## Screens
| Address | Screen |
|---|---|
| `/app/dcc` | Summary: unread, awaiting my reply, my review tasks, awaited by our company, revisions received this week, late VDRL; announcement board; latest incoming mail; average RFI/TQ response time; pending / late response tables by company (both directions). |
| `/app/dcc/mail` | Mailbox: Inbox · Awaiting my reply · Replies I am waiting for · Sent · Drafts · Announcements · Company box · Late. Filters: project, type, date, search. Mail log CSV. |
| `/app/dcc/mail/new` | Compose: person / company / team picker (To, Cc, Bcc), type → response + due date suggestion, reason for issue, add documents from the register (search), attachments, classification (discipline, WPS, cost code), PO / NCR / WPS link, confidential, announcement. `?reply= &all=1 ?fwd= ?draft= ?revs=` |
| `/app/dcc/mail/[id]` | Mail and its thread; read / response status per recipient; documents (rev, status, code, download); attachments; links; Reply / Reply all / Forward / Transmittal form (printable, with signed receipt) / close thread / response given. |
| `/app/dcc/documents` | Register: Our register · Inbound documents · All. Indicator cards, filters (discipline, type, purpose, code, all revisions, cancelled), bulk selection → Transmittal / Send for review, MDR CSV. |
| `/app/dcc/documents/upload` | Bulk upload (drag and drop); no. + rev from the file name; empty no. filled automatically; row without file (planned document); "process and prepare transmittal / send for review". `?doc=` new revision, `?vdr=` supplier submission. |
| `/app/dcc/documents/[id]` | Document card: revisions (publish / cancel), distribution trail, mail, reviews and comments, details. |
| `/app/dcc/reviews` | My tasks · In progress · Completed · All; step progress bar, delay. |
| `/app/dcc/reviews/new` | Start a workflow: template or 4 steps by hand, company the result returns to, save as template. |
| `/app/dcc/reviews/[id]` | Step timeline, decision form (A/B/C/D, code per document, comment), hand over, PDF preview, CRS, stop, send result. |
| `/app/dcc/supplier` | VDRL: items per order, planned / submitted / rev / submission count / code / status, delay; add item and standard list; Submit · Review. A supplier company sees only its own items. |
| `/app/dcc/settings` | Companies and members (role: member / document controller / company administrator), create companies from orders, project participants, distribution matrix, workflow templates, type and code dictionary. |
| `/api/dcc/print/[id]` | Mail / transmittal cover form (HTML, print). |
| `/api/dcc/export` | `kind=register` MDR · `kind=mail` mail log · `kind=crs&review=` comment sheet. |
| `/api/dcc/file/[rev]` | Revision file (signed link; `?inline=1` preview). |
| `/api/cron/dcc` | Daily: mail 2 days before / past its response date (recipient + sender), late review steps (reviewer + initiator), late VDRL on Mondays (supplier controllers). |

## Data model (`supabase/migrations/0022_dcc.sql`)
`dc_orgs` · `dc_org_members` · `dc_project_orgs` · `dc_counters` · `dc_documents` · `dc_revisions` · `dc_shares` · `dc_mail` · `dc_mail_recipients` · `dc_mail_docs` · `dc_mail_links` · `dc_dist_rules` · `dc_wf_templates` · `dc_reviews` · `dc_review_docs` · `dc_review_steps` · `dc_review_tasks` · `dc_review_comments` · `vdr_items` (+11 columns).
Functions: `dc_ensure_home`, `dc_my_orgs`, `dc_is_home`, `dc_next`, `dc_import_legacy`, visibility helpers. Attachments use the existing `attachments` table and storage (`dcc/…` path).

## Setup
1. Run `supabase/migrations/0022_dcc.sql` (old `documents_register` rows are carried over; safe to re-run).
2. Demo: `seed_demo.sql` then `seed_dcc.sql` (6 companies, 12 documents, 11 mail items, 2 workflows, 8 VDRL items). The first user stays in the main company; the next 3 users become consultant, mechanical subcontractor and client in that order → to try it through different companies' eyes.
3. DCC › Settings: correct the main company's code and name, add external companies and their members, define project participants and the distribution matrix.
4. Scheduled job: the database runs `dc_remind()` by itself (pg_cron, 07:52 Turkey time). Only without pg_cron: system cron `curl -H "Authorization: Bearer $CRON_SECRET" https://erp.example.com/api/cron/dcc`.

## Verification (24.11.2026)
All migrations from scratch + two seeds were run on Postgres 16; RLS was tried with users of different companies: the consultant sees only the 2 documents sent to them, the client 1, the subcontractor only its own 2; a draft is invisible to the recipient and visible once sent; a recipient sees confidential mail, another member of the recipient company does not; no mail / document can be opened in another company's name; an external company cannot write to the settings table. `tsc` and `next build` clean.

## Known limits · next steps
- No markup on PDFs (cloud, arrow, stamp); comments are kept as a CRS with page / clause references, and there is PDF preview. Next step: pin + stamp on drawings with pdf.js (the same as the floor plan pin in NCR).
- Attachments sit in the `attachments` storage under the "active users can read" rule; a user of another company who knows the file path could in theory download it. Next step: narrow the storage rule with `dc_shares`.
- Bcc recipients are hidden only on screen (the recipient row is readable in the database).
- Aconex "Packages", "Tender" (tender transmittal where recipients do not see each other), Outlook add-in, bringing in mail received by e-mail: next version.
- The document numbering rule cannot be configured per project (fixed `JOBNO-DISCIPLINE-TYPE-SEQUENCE`).
