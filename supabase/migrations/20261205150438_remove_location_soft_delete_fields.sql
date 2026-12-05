-- Location row presence is registration; deletion leaves no cooldown history.
alter table private.profile_locations
  drop column active,
  drop column changed_at;

create or replace function public.my_location()
returns table(sido text, sigungu text, visible boolean)
language sql stable security definer set search_path = '' as $$
  select l.sido, l.sigungu, l.visible from private.profile_locations l
    where l.profile_id = (select public.my_profile_id());
$$;

create or replace function public.save_my_location(region_sido text, region_sigungu text, share_location boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := private.require_active_profile();
begin
  perform 1 from public.profiles where id = owner_id for update;
  if not exists (select 1 from private.valid_regions where sido = region_sido and sigungu = region_sigungu) then
    raise check_violation using message = 'INVALID_REGION';
  end if;
  insert into private.profile_locations(profile_id, sido, sigungu, visible)
  values (owner_id, region_sido, region_sigungu, share_location)
  on conflict (profile_id) do update set sido = excluded.sido, sigungu = excluded.sigungu,
    visible = excluded.visible;
end;
$$;

create or replace function public.share_my_location(share_location boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := private.require_active_profile();
begin
  perform 1 from public.profiles where id = owner_id for update;
  update private.profile_locations set visible = share_location where profile_id = owner_id;
end;
$$;

create or replace function public.nearby_profiles()
returns table(id uuid, nickname text, tagline text, is_example boolean, look jsonb, tier text)
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := private.require_active_profile();
  mine private.profile_locations;
  call_count int;
begin
  select * into mine from private.profile_locations where profile_id = owner_id;
  if not found then return; end if;
  insert into private.nearby_calls as history (profile_id, bucket, calls)
  values (owner_id, date_trunc('minute', now()), 1)
  on conflict (profile_id) do update set
    calls = case when history.bucket = excluded.bucket then history.calls + 1 else 1 end,
    bucket = excluded.bucket
  returning calls into call_count;
  if call_count > 10 then raise raise_exception using message = 'NEARBY_RATE_LIMIT'; end if;
  return query
    with candidates as (
      select p.id, p.nickname, p.tagline, p.is_example, p.look,
        case when l.sido = mine.sido and l.sigungu = mine.sigungu then 1
             when l.sido = mine.sido then 2 else 3 end as distance_rank
      from private.profile_locations l join public.profiles p on p.id = l.profile_id
      where l.profile_id <> owner_id and l.visible
    ), ranked as (
      select c.*, row_number() over (partition by distance_rank order by random()) as n from candidates c
    )
    select r.id, r.nickname, r.tagline, r.is_example, r.look,
      (array['sigungu', 'sido', 'nation'])[distance_rank]
    from ranked r where n <= 2 order by distance_rank, n;
end;
$$;
