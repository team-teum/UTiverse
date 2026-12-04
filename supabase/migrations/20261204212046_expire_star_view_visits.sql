-- The total lives on the post; only the short-lived retry and cooldown records expire.
create index star_view_visits_expiry on private.star_view_visits (viewed_at);

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule(
  'expire-star-view-visits',
  '15 seconds',
  $$delete from private.star_view_visits where viewed_at < now() - interval '1 minute'$$
);
