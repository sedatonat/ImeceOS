-- 0059 · Closing fixes after the 24-hour plan.
--

-- ───────────── Expense receipts: only the claimant and who decides expenses ─────────────
-- Expense receipt: seen only by the claimant and whoever approves the expense (the exp_claims row rule applies as is).
drop policy if exists exp_receipt_wall on public.attachments;
create policy exp_receipt_wall on public.attachments as restrictive for all to public
  using (doc_type <> 'exp_claim' or exists (select 1 from public.exp_claims e where e.id = attachments.doc_id))
  with check (doc_type <> 'exp_claim' or exists (select 1 from public.exp_claims e where e.id = attachments.doc_id));

-- ───────────── Audit log: written only through audit_write() ─────────────
-- App users cannot write to the audit log directly; src/lib/audit.ts calls audit_write().
revoke insert, update, delete on public.audit_log from authenticated, anon;

-- Every migration from here on records itself (kurulum/olustur.mjs does it too, harmlessly twice).
insert into ops.schema_versions(version) values ('0059_closing_fixes') on conflict do nothing;
