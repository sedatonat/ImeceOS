-- The daily reports written by the daily flow had no summary of the day. It is now taken from the crews' own lines. Needs the daily flow (demo_feed.day_text); safe to run again.
select demo_feed.day_text(date '2026-12-19', date '2026-12-24');
select report_date, count(*) as reports, count(work_done) as with_text, min(work_done) as example from daily_reports where report_date >= date '2026-12-19' group by 1 order by 1;
