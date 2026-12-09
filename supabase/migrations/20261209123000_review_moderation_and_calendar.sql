-- A key's retirement window starts after a successful Worker switch, not when it was created.
alter table private.moderation_keys add column prune_after timestamptz;

-- Custom nicknames are set after authentication through the moderated profile update.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, nickname) values (new.id, '여행자');
  return new;
end;
$$;

-- Community suggestions do not reserve URLs in the official crawler's queue.
alter table private.event_candidates drop constraint event_candidates_source_url_key,
  add unique (source, source_url);

create or replace function private.submit_event(
  new_title text, new_date date, new_place text, new_host text,
  new_end_date date default null, new_time text default null, new_url text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := private.require_active_profile();
  url text := nullif(pg_catalog.btrim(new_url), '');
begin
  if nullif(pg_catalog.btrim(new_title), '') is null or new_date is null
     or pg_catalog.char_length(pg_catalog.btrim(new_title)) > 80
     or pg_catalog.char_length(coalesce(new_place, '')) > 60
     or pg_catalog.char_length(coalesce(new_host, '')) > 40
     or pg_catalog.char_length(coalesce(new_time, '')) > 30
     or (url is not null and (url !~ '^https?://[^\s]+$' or pg_catalog.char_length(url) > 500))
     or new_date < (now() at time zone 'Asia/Seoul')::date
     or (new_end_date is not null and new_end_date < new_date) then
    raise invalid_parameter_value using message = 'INVALID_EVENT';
  end if;
  if (select pg_catalog.count(*) from private.event_candidates
      where submitted_by = owner_id and status = 'pending') >= 5 then
    raise check_violation using message = 'TOO_MANY_PENDING';
  end if;
  insert into private.event_candidates
    (source, source_url, title, date, end_date, time, place, host, submitted_by)
  values ('community', url, pg_catalog.btrim(new_title), new_date, new_end_date,
    nullif(pg_catalog.btrim(new_time), ''), coalesce(pg_catalog.btrim(new_place), ''),
    coalesce(pg_catalog.btrim(new_host), ''), owner_id)
  on conflict (source, source_url) do nothing;
end;
$$;

-- Storage must be private so a known object URL cannot bypass the star's hold.
create index stars_photo_path on public.stars(photo_path) where photo_path is not null;
do $$
begin
  if pg_catalog.to_regclass('storage.buckets') is null then return; end if;
  update storage.buckets set public = false where id = 'star-photos';
  create policy star_photos_select_published on storage.objects for select to anon, authenticated
    using (bucket_id = 'star-photos' and exists (
      select 1 from public.stars s where s.photo_path = objects.name and not s.held
    ));
end;
$$;

create table private.star_photo_removals (
  path text primary key,
  queued_at timestamptz not null default now()
);
revoke all on private.star_photo_removals from public, anon, authenticated;

create function private.queue_star_photo_removal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.photo_path is not null and not exists (
    select 1 from public.stars s where s.photo_path = old.photo_path
  ) then
    insert into private.star_photo_removals (path) values (old.photo_path) on conflict do nothing;
  end if;
  return old;
end;
$$;
revoke all on function private.queue_star_photo_removal() from public, anon, authenticated;
create trigger queue_star_photo_removal after delete on public.stars
  for each row execute function private.queue_star_photo_removal();

-- Only the Worker can drain the queue. Storage objects must be deleted via its API.
create function private.pending_star_photo_removals()
returns text[] language sql stable security definer set search_path = '' as $$
  select array(select q.path from private.star_photo_removals q
    where not exists (select 1 from public.stars s where s.photo_path = q.path)
    order by q.queued_at, q.path limit 50);
$$;

create function private.complete_star_photo_removals(paths text[])
returns void language sql security definer set search_path = '' as $$
  delete from private.star_photo_removals where path = any(paths);
$$;

create function public.pending_star_photo_removals()
returns text[] language sql stable security invoker set search_path = ''
begin atomic
  select private.pending_star_photo_removals();
end;

create function public.complete_star_photo_removals(paths text[])
returns void language sql security invoker set search_path = ''
begin atomic
  select private.complete_star_photo_removals(paths);
end;

revoke all on function
  private.pending_star_photo_removals(), private.complete_star_photo_removals(text[]),
  public.pending_star_photo_removals(), public.complete_star_photo_removals(text[])
from public, anon, authenticated;
grant execute on function
  private.pending_star_photo_removals(), private.complete_star_photo_removals(text[]),
  public.pending_star_photo_removals(), public.complete_star_photo_removals(text[])
to service_role;
