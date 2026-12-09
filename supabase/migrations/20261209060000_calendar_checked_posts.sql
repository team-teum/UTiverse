-- Official notices the calendar crawler has already had the AI read, event or not.
-- The crawler never reads these again, so a dismissed suggestion is not re-proposed
-- and a non-event notice is not paid for twice. Written only by the scheduled job
-- through the session pooler; no browser role can see it.
create table private.calendar_checked_posts (
  url text primary key,
  checked_at timestamptz not null default now()
);
alter table private.calendar_checked_posts enable row level security;
revoke all on table private.calendar_checked_posts from public, anon, authenticated;
