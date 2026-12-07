-- 0026 · Güvenlik sıkılaştırma (Supabase Security Advisor bulguları)
-- Giriş yapmamış (anon) kullanıcı veri yazan / sayaç ilerleten fonksiyonları çağıramasın.
-- is_active / is_admin gibi RLS yardımcılarına dokunulmaz: {public} politikalar onları kullanıyor.

revoke execute on function public.dc_import_legacy() from public, anon, authenticated;
revoke execute on function public.dc_ensure_home() from public, anon;
revoke execute on function public.dc_next(uuid, uuid, text) from public, anon;
revoke execute on function public.eq_next(text) from public, anon;
revoke execute on function public.eq_charge_post(text) from public, anon;
revoke execute on function public.eq_charge_run(text) from public, anon;
revoke execute on function public.tm_next_meeting() from public, anon;
grant execute on function public.dc_ensure_home() to authenticated;
grant execute on function public.dc_next(uuid, uuid, text) to authenticated;
grant execute on function public.eq_next(text) to authenticated;
grant execute on function public.eq_charge_post(text) to authenticated;
grant execute on function public.eq_charge_run(text) to authenticated;
grant execute on function public.tm_next_meeting() to authenticated;

-- Tetikleyici fonksiyonları: RPC listesinden çıkar
do $$ declare f text; begin
  foreach f in array array['dc_rev_after_insert()','eq_assignment_guard()','eq_assignment_sync()','eq_usage_fill()','eq_usage_meter()','eq_wo_sync()','handle_new_user()','po_line_to_inventory()','po_line_to_pack()','tm_item_key()','track_line()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- search_path sabitle
alter function public.mr_next_seq set search_path = public;
alter function public.shipment_scn set search_path = public;
alter function public.po_number set search_path = public;
alter function public.tm_touch() set search_path = public;
alter function public.tm_recurs_on(public.tm_recurrences, date) set search_path = public;
alter function public.dc_mail_before_insert() set search_path = public;
alter function public.eq_own_row set search_path = public;
