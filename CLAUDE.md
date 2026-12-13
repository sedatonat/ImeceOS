# ImeceOS

Open source (Apache 2.0), self-hosted, multi-organisation ERP for construction / EPC.
The project owner does not write code; **explain in plain Turkish**.

- Principles: `docs/FELSEFE.md`. Foundation: `docs/TEMEL-TASARIM.md`.
- Stack: Next.js (App Router), TypeScript, Tailwind, Supabase.
- Table / field names are English `snake_case`. Interface in English + Turkish.
- Every business table has `org_id` and RLS; no rule means no access. Every button has a permission name: `module.record.action`.
- Public repository: never write real company / person data, personal e-mails or keys.
- Migration number = highest + 1. Run `npm test` after every task.

## Current application
- Screens `src/app/app/*`, API `src/app/api/*`, business logic `src/lib/*`, menu `src/lib/apps.ts`, UI kit `src/components/ui.tsx`.
- Module prefixes: `dc_` DCC · `eq_` Equipment · `tm_` Tasks · `pl_` Planning · `fin_` Cost · `qc_` QA/QC · `lg_` Logistics.
- The logistics map (`/app/tracking`) and the 3D warehouse (`/app/warehouse/3d`) are reference screens: do not touch unless asked.
