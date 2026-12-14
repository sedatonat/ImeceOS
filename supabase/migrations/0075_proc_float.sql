-- 0075: procurement float vs ROS. Additive columns on proc_schedule; nulls keep today's behaviour.
-- ros_date: required on site (falls back to the earliest open PO-line / MR ROS in the app).
-- approval_weeks / inspection_weeks: buffers before the order (approval) and before shipment (inspection, FAT).
-- expected_delivery: expeditor's latest forecast (falls back to po.delivery_date).
-- expeditor: owner of the late-delivery alert together with the buyer.
alter table public.proc_schedule
  add column if not exists ros_date date,
  add column if not exists approval_weeks int not null default 0 check (approval_weeks >= 0),
  add column if not exists inspection_weeks int not null default 0 check (inspection_weeks >= 0),
  add column if not exists expected_delivery date,
  add column if not exists expeditor uuid references auth.users(id);

insert into ops.schema_versions(version) values ('0075_proc_float') on conflict do nothing;
