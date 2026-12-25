**English** | [Türkçe](README.tr.md)

# ImeceOS

**Open, free ERP for construction and EPC companies.**

## Why?

Drawing on my experience in procurement and supply chain, EPC project management, site, warehouse and quality, I want to build something everyone can benefit from.

You do not have to use it. Fork it and run it for your company, or just take inspiration. The ideas are completely free.

Ideas, criticism and contributions are welcome. I am open to sharing and act on suggestions quickly. Simply [open an issue](../../issues/new); no coding needed.

Sedat Onat

**Status:** early.

## What's inside

One platform from the purchase request to the final payment, organised as modules you can switch on or off:

- **Supply chain:** material requests, RFQs and bid comparison, purchase orders, supplier register, expediting, logistics map, warehouse and stock.
- **Projects and site:** task management, planning, daily site reports, equipment, HSE, QA/QC with non-conformance reports (NCR).
- **Documents:** document control (DCC) with transmittals, workflows and supplier document registers.
- **Money and people:** cost and finance, accounting, e-documents, HR, payroll, IT.
- **Overview:** dashboards, reports and KPIs, organisation chart, approvals and notifications.

## Principles

- **Site first.** Every workflow must work on a phone, on site.
- **Enter once, use along the chain.** The same item code from request to order, delivery, warehouse and payment.
- **Permissions live in the database,** closed by default, and the screen explains why you can or cannot see something.
- **Time is measured on records, not on people.** No ranking or hidden monitoring of staff.
- **Your data is yours.** Full export, self-hosted, every module optional.

Full list: [docs/FELSEFE.md](docs/FELSEFE.md) (in Turkish).

## Built with

Next.js, TypeScript, Tailwind and Supabase (Postgres with row level security). English and Turkish interface.

## Licence

- **Code:** [Apache 2.0](LICENSE)
- **Documents and ideas** (this README, `docs/`): [CC BY 4.0](docs/LICENSE.md). Use them freely, with credit.

## Documents

- Design: [docs/FELSEFE.md](docs/FELSEFE.md), [docs/TEMEL-TASARIM.md](docs/TEMEL-TASARIM.md) (in Turkish)
- Database: `supabase/migrations/`

## Install

You need a free [Supabase](https://supabase.com) account (database and sign-in), [Node.js](https://nodejs.org) 20 or newer, and for publishing a [Vercel](https://vercel.com) account.

1. **Create a Supabase project.**
2. **Build the database.** Join all files in order into one, copy everything into Supabase › SQL Editor and press Run. If it warns about row level security, choose "Run without RLS" (the script turns it on itself).

   ```bash
   cat supabase/migrations/*.sql > install.sql
   ```

3. **Name the first administrator** in the SQL Editor, before signing up:

   ```sql
   insert into public.admin_emails(email) values ('you@example.com');
   ```

4. **Copy the keys.** `cp .env.example .env.local`, then fill in the project URL and the publishable (anon) key from Supabase › Project Settings › API. The service role key is needed for invitations and e-mail; never publish it.
5. **Start it.** `npm install`, then `npm run dev`, and open http://localhost:3000. Sign up with the e-mail from step 3.
6. **Publish (optional).** Import the repository in Vercel, add the same variables plus `NEXT_PUBLIC_SITE_URL` (and `CRON_SECRET` if you send e-mails; everything else that runs by itself runs in the database), and put the Vercel address into Supabase › Authentication › URL Configuration.

**Updating:** back up first, then run only the new migration files, in order.

## Organisations and permissions

- Manage at `/kurulus`: units, modules, members, permission profiles, open-work overview, history.
- Every organisation sees only its own records, enforced by the database.
- New members get the "Standard" profile; actions can be removed per person.
- Run `npm test` after changing a migration.

## Money and approvals

- Approving invoices and progress payments needs the "Finans onayı" (finance approval) profile; administrators have it.
- Numbers: `1.250,5` (Turkish) or `1,250.5` (English). An unclear entry such as `1.125` in Turkish is refused rather than guessed.
