-- 107: no invented score on a real firm (Sedat's decision, 2026-12-30). Runs after 104 and migration 0188.
-- The demo vendors carry the names of real firms since 104: they are no longer scored and their invented ratings go.
-- The ratings are kept in demo_feed.*_before_107, which is also the way back. Can be run again.
begin;
create table if not exists demo_feed.vendor_ratings_before_107 as
  select r.* from vendor_ratings r join demo_feed.vendors_before_104 b on b.id = r.vendor_id;
create table if not exists demo_feed.vendor_period_ratings_before_107 as
  select r.* from vendor_period_ratings r join demo_feed.vendors_before_104 b on b.id = r.vendor_id;
alter table demo_feed.vendor_ratings_before_107 enable row level security;
alter table demo_feed.vendor_period_ratings_before_107 enable row level security;
delete from vendor_ratings r using demo_feed.vendor_ratings_before_107 b where b.id = r.id;
delete from vendor_period_ratings r using demo_feed.vendor_period_ratings_before_107 b where b.id = r.id;
update vendors v set scored = false from demo_feed.vendors_before_104 b where b.id = v.id and v.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and v.scored;
commit;
