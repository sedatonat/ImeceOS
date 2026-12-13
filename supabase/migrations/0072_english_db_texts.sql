-- Texts the database writes itself (notifications, blocker lists, invitation results) become English.
-- Turkish users still see Turkish: the app translates them when shown (src/locales/tr/database.ts).
-- Each function is rewritten from its current definition; only the listed literals change.
do $do$
declare
  r record; def text; changed text; i int;
  pairs text[] := array[
    [$m$work_overview$m$,$m$'Destek talebi'$m$,$m$'Support ticket'$m$],
    [$m$work_overview$m$,$m$'Fatura'$m$,$m$'Invoice'$m$],
    [$m$work_overview$m$,$m$'Görev'$m$,$m$'Task'$m$],
    [$m$work_overview$m$,$m$'Hakediş'$m$,$m$'Progress payment'$m$],
    [$m$work_overview$m$,$m$'Makina talebi'$m$,$m$'Equipment request'$m$],
    [$m$work_overview$m$,$m$'Muayene'$m$,$m$'Inspection'$m$],
    [$m$work_overview$m$,$m$'Saha yürüyüşü'$m$,$m$'Site walk'$m$],
    [$m$work_overview$m$,$m$'Sayım'$m$,$m$'Stock count'$m$],
    [$m$work_overview$m$,$m$'Sertifika'$m$,$m$'Certificate'$m$],
    [$m$work_overview$m$,$m$'Sevkiyat'$m$,$m$'Shipment'$m$],
    [$m$work_overview$m$,$m$'Sipariş'$m$,$m$'Order'$m$],
    [$m$work_overview$m$,$m$'Talep (MR)'$m$,$m$'Requisition (MR)'$m$],
    [$m$work_overview$m$,$m$'Teklif talebi'$m$,$m$'Request for quotation'$m$],
    [$m$work_overview$m$,$m$'Yazışma'$m$,$m$'Correspondence'$m$],
    [$m$work_overview$m$,$m$'Ambar belgesi'$m$,$m$'Warehouse document'$m$],
    [$m$work_overview$m$,$m$'Bütçe değişikliği'$m$,$m$'Budget change'$m$],
    [$m$work_overview$m$,$m$'Çalışma izni'$m$,$m$'Permit to work'$m$],
    [$m$work_overview$m$,$m$'İSG olayı'$m$,$m$'HSE event'$m$],
    [$m$work_overview$m$,$m$'İnceleme'$m$,$m$'Review'$m$],
    [$m$work_overview$m$,$m$'İzin talebi'$m$,$m$'Leave request'$m$],
    [$m$work_overview$m$,$m$'İş emri'$m$,$m$'Work order'$m$],
    [$m$eq_assignment_guard$m$,$m$'%s eksik, %s süresi geçmiş belge%s'$m$,$m$'%s missing, %s expired documents%s'$m$],
    [$m$eq_assignment_guard$m$,$m$', son muayene RET'$m$,$m$', last inspection rejected'$m$],
    [$m$hr_certificate_notices$m$,$m$'Belgenin süresi doldu: '$m$,$m$'Certificate expired: '$m$],
    [$m$hr_certificate_notices$m$,$m$'Belgenin süresi doluyor: '$m$,$m$'Certificate expiring: '$m$],
    [$m$hr_certificate_notices$m$,$m$'/app/ik?id='$m$,$m$'/app/hr?id='$m$],
    [$m$po_close_blockers$m$,$m$'onay bekleyen mal kabulü var'$m$,$m$'a goods receipt is awaiting approval'$m$],
    [$m$po_close_blockers$m$,$m$'%s onaylanmamış fatura var'$m$,$m$'%s unapproved invoices'$m$],
    [$m$po_close_blockers$m$,$m$'%s kalemde teslim alınmamış miktar var (kalanı iptal için siparişi revize edip miktarı düşürün)'$m$,$m$'%s lines have quantity not yet received (to cancel the rest, revise the order and reduce the quantity)'$m$],
    [$m$po_close_blockers$m$,$m$'%s kalemde teslim alınıp faturalanmamış miktar var'$m$,$m$'%s lines have received quantity not yet invoiced'$m$],
    [$m$qc_cert_notify$m$,$m$'%s · %s imzanızı bekliyor'$m$,$m$'%s · %s is awaiting your signature'$m$],
    [$m$qc_cert_notify$m$,$m$'imzalandı'$m$,$m$'signed'$m$],
    [$m$qc_cert_notify$m$,$m$'reddedildi'$m$,$m$'rejected'$m$],
    [$m$qc_inspection_notify$m$,$m$'planlandı'$m$,$m$'scheduled'$m$],
    [$m$qc_inspection_notify$m$,$m$'muayene talebi'$m$,$m$'inspection request'$m$],
    [$m$qc_inspection_notify$m$,$m$'Bekleme noktası aşım onayı · %s'$m$,$m$'Hold point override approval · %s'$m$],
    [$m$qc_inspection_notify$m$,$m$'%s sonuç %s · %s'$m$,$m$'%s result %s · %s'$m$],
    [$m$qc_itp_notify$m$,$m$'%s rev %s onayınızda · %s'$m$,$m$'%s rev %s is awaiting your approval · %s'$m$],
    [$m$qc_itp_notify$m$,$m$'onaylandı (A)'$m$,$m$'approved (A)'$m$],
    [$m$qc_itp_notify$m$,$m$'notlu onay (B)'$m$,$m$'approved with notes (B)'$m$],
    [$m$qc_itp_notify$m$,$m$'reddedildi (C)'$m$,$m$'rejected (C)'$m$],
    [$m$qc_punch_notify$m$,$m$'düzeltme bekleniyor'$m$,$m$'awaiting correction'$m$],
    [$m$qc_punch_notify$m$,$m$'kabul edilmedi'$m$,$m$'not accepted'$m$],
    [$m$qc_punch_notify$m$,$m$'kontrolünüzü bekliyor'$m$,$m$'awaiting your check'$m$],
    [$m$qc_punch_notify$m$,$m$'itiraz'$m$,$m$'disputed'$m$],
    [$m$qc_punch_notify$m$,$m$'kapandı'$m$,$m$'closed'$m$],
    [$m$qc_punch_notify$m$,$m$'Kategori '$m$,$m$'Category '$m$],
    [$m$qc_punch_notify$m$,$m$' · termin '$m$,$m$' · due '$m$],
    [$m$qc_punch_deduct$m$,$m$'%s → hakediş %s: %s kesinti'$m$,$m$'%s → progress payment %s: %s deducted'$m$],
    [$m$qc_punch_undeduct$m$,$m$' kesintisi geri alındı'$m$,$m$' deduction reversed'$m$],
    [$m$qc_system_blockers$m$,$m$'%s açık punch (%s)'$m$,$m$'%s open punch items (%s)'$m$],
    [$m$qc_system_blockers$m$,$m$'%s sonuçlanmamış / reddedilmiş muayene'$m$,$m$'%s inspections without a result or rejected'$m$],
    [$m$qc_system_blockers$m$,$m$'%s muayenenin ıslak imzalı formu eksik'$m$,$m$'%s inspections are missing the wet-signed form'$m$],
    [$m$qc_system_blockers$m$,$m$'%s açık majör/kritik NCR'$m$,$m$'%s open major/critical NCRs'$m$],
    [$m$qc_system_blockers$m$,$m$'MC sertifikası imzalı değil'$m$,$m$'The MC certificate is not signed'$m$],
    [$m$qc_system_blockers$m$,$m$'RFC sertifikası imzalı değil'$m$,$m$'The RFC certificate is not signed'$m$],
    [$m$qc_system_blockers$m$,$m$'Geçici kabul (PAC) imzalı değil'$m$,$m$'Provisional acceptance (PAC) is not signed'$m$],
    [$m$tm_run_cron$m$,$m$'Yarın termin: '$m$,$m$'Due tomorrow: '$m$],
    [$m$tm_run_cron$m$,$m$'Gecikti: '$m$,$m$'Overdue: '$m$],
    [$m$tm_run_cron$m$,$m$' · termin '$m$,$m$' · due '$m$],
    [$m$tm_run_cron$m$,$m$'7 gündür güncellenmedi: '$m$,$m$'Not updated for 7 days: '$m$],
    [$m$tm_run_cron$m$,$m$'14 gündür güncellenmedi: '$m$,$m$'Not updated for 14 days: '$m$],
    [$m$user_invite_add$m$,$m$'geçersiz e-posta'$m$,$m$'invalid e-mail'$m$],
    [$m$user_invite_add$m$,$m$'bekleyen davet yenilendi'$m$,$m$'pending invitation renewed'$m$],
    [$m$user_invite_add$m$,$m$'mevcut kullanıcı firmaya bağlandı'$m$,$m$'existing user linked to the company'$m$],
    [$m$user_invite_add$m$,$m$'onay bekleyen hesap açıldı'$m$,$m$'account opened, awaiting approval'$m$],
    [$m$user_invite_link$m$,$m$'hesap kapalı ('$m$,$m$'account closed ('$m$],
    [$m$user_invite_link$m$,$m$'admin onayı bekliyor'$m$,$m$'awaiting admin approval'$m$],
    [$m$user_invite_link$m$,$m$'Davetli onay bekliyor'$m$,$m$'Invitee is awaiting approval'$m$],
    [$m$user_invite_link$m$,$m$'başka firmada kayıtlı: '$m$,$m$'registered with another company: '$m$],
    [$m$user_invite_link$m$,$m$'Davet kabul edildi'$m$,$m$'Invitation accepted'$m$],
    [$m$user_invite_on_approve$m$,$m$'admin onayı bekliyor'$m$,$m$'awaiting admin approval'$m$],
    [$m$tm_space_board$m$,$m$Sadece benim$m$,$m$Only mine$m$],
    [$m$tm_space_board$m$,$m$Bana atananlar$m$,$m$Assigned to me$m$],
    [$m$tm_space_board$m$,$m$Son güncellenen$m$,$m$Recently updated$m$],
    [$m$tm_space_board$m$,$m$Son 1 günde değişenler$m$,$m$Changed in the last day$m$]
  ];
begin
  for r in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and p.proname in (select distinct pairs[g][1] from generate_subscripts(pairs, 1) g) loop
    def := pg_get_functiondef(r.oid);
    changed := def;
    for i in 1 .. array_length(pairs, 1) loop
      if pairs[i][1] = r.proname then changed := replace(changed, pairs[i][2], pairs[i][3]); end if;
    end loop;
    if changed <> def then execute changed; end if;
  end loop;
end $do$;

-- Values that are compared or shown again.
update public.user_invites set result_note = 'awaiting admin approval' where result_note = 'admin onayı bekliyor';
update public.tm_filters set name = 'Only mine', description = 'Assigned to me' where name = 'Sadece benim' and description = 'Bana atananlar';
update public.tm_filters set name = 'Recently updated', description = 'Changed in the last day' where name = 'Son güncellenen' and description = 'Son 1 günde değişenler';

insert into ops.schema_versions(version) values ('0072_english_db_texts') on conflict do nothing;
