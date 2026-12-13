# Task Management (Jira logic) · setup and structure

Design and decisions: `claude/task-management-jira.md` in the ERP project and `SOPS008XA/KARARLAR.md` (T-01…T-08).
Clickable design demo: `docs/demo/task-management.html` (open in a browser, no server needed).

## Setup
1. Run `supabase/migrations/0024_tasks.sql` (safe to re-run). Old records are carried over:
   coordination cards → tasks (`source = coord`), routine templates → recurrence rules, meeting actions → ACT tasks.
   Old tables are not deleted.
2. For demo data: `supabase/seed_tasks.sql` (spaces 10001-PRC, 10001-SITE, 10002-LOG; a PO waiting for approval, subtasks, a meeting, recurring tasks).
3. Scheduled job: `supabase/migrations/0025_tasks_pg_cron.sql` — pg_cron in the database runs `tm_run_cron()` hourly
   (opens recurring tasks, sends due date / overdue / stalled notifications). No secret needed; the same on-prem (K-03).
   Fallback: `GET /api/cron/tasks` + `Authorization: Bearer <CRON_SECRET>` header (needs SUPABASE_SERVICE_ROLE_KEY; not added to vercel.json).

## Screens (`/app/tasks`)
| Path | What |
|---|---|
| `/app/tasks` | My work: assigned to me, overdue, waiting for my approval, followed |
| `/app/tasks/spaces` | Spaces (project × department, T-06) and new space |
| `/app/tasks/s/<KEY>` | Board: drag and drop; transition rules on the server; WIP; quick filter; swimlanes |
| `/app/tasks/s/<KEY>/settings` | Lead, team, WIP, period switch, members and their roles |
| `/app/tasks/i/<KEY-N>` | Task detail: transitions, approval, subtasks, checklist, links, ERP records, comments, history |
| `/app/tasks/new` | Create a task |
| `/app/tasks/search?q=` | TQL query + saved filter (list view) |
| `/app/tasks/approvals` | My approvals |
| `/app/tasks/recurring` | Recurring tasks + compliance |
| `/app/tasks/meetings` | Meetings and actions |
| `/app/tasks/delegations` | Delegation (leave) — the approval step goes to the delegate |
| `/app/tasks/workflows` | Workflows: status diagram, transition rules |

Old addresses (under `/app/routines…`, `/app/expediting/coordination…`) redirect to the new pages (T-08).

## Data model
`tm_statuses`, `tm_workflows`, `tm_transitions` (conditions / validators / post / screen / approval), `tm_work_types`,
`tm_spaces`, `tm_space_members`, `tm_items` (key set by trigger: `<SPACE>-<n>`), `tm_item_assignees`, `tm_watchers`,
`tm_links`, `tm_record_links` (WPS, CC, ITM, MR, RFQ, PO, SHP, TRP, NCR …), `tm_checklist`, `tm_comments`, `tm_history` (append only),
`tm_approvals`, `tm_recurrences`, `tm_meetings`, `tm_filters`.

## Code
- `src/lib/tasks.ts` — constants, TQL parser and in-memory evaluator, recurrence calculation (client + server).
- `src/lib/tasks-server.ts` — catalogue, space role, transition engine (condition → validator → approval → status → post), notification, recurrence.
- `src/app/app/tasks/actions.ts` — server actions.

## Known limits (next stages)
- No workflow editor: workflows come from the tables in the migration and are changed with SQL (v2).
- TQL has no OR; queries run in memory (5,000 task limit). To be translated to SQL as the task count grows.
- Timeline (Gantt), workload, sprint screen, automation editor, dashboard: v2–v3.
- The External role (T-07) exists in RLS; merging it with DCC company membership is open (D-13).
