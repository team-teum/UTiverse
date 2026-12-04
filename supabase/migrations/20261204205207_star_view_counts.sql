alter table public.stars
  add column view_count bigint not null default 0 check (view_count >= 0);

create table private.star_view_visits (
  star_id uuid not null references public.stars(id) on delete cascade,
  visit_id uuid not null,
  session_id uuid not null,
  viewed_at timestamptz not null,
  primary key (star_id, visit_id)
);
alter table private.star_view_visits enable row level security;
revoke all on private.star_view_visits from public, anon, authenticated;
create index star_view_visits_recent on private.star_view_visits (star_id, session_id, viewed_at desc);

create function public.record_star_view(target_id uuid, visit_id uuid, session_id uuid)
returns bigint
language plpgsql strict security definer set search_path = '' as $$
declare
  total bigint;
  recorded_at timestamptz;
begin
  -- Serialize qualification and counting for the same public post.
  select s.view_count into total from public.stars s where s.id = target_id for no key update;
  if not found then return null; end if;

  recorded_at := clock_timestamp();
  if exists (
    select 1 from private.star_view_visits v
    where v.star_id = target_id and v.session_id = record_star_view.session_id
      and v.viewed_at > recorded_at - interval '5 seconds'
  ) then return total; end if;

  insert into private.star_view_visits (star_id, visit_id, session_id, viewed_at)
  values (target_id, visit_id, session_id, recorded_at)
  on conflict on constraint star_view_visits_pkey do nothing;
  if found then
    update public.stars s set view_count = s.view_count + 1 where s.id = target_id
    returning s.view_count into total;
  end if;
  return total;
end;
$$;
revoke all on function public.record_star_view(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_star_view(uuid, uuid, uuid) to anon, authenticated;
