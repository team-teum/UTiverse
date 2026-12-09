-- 앱의 「+ 일정 등록하기」: 로그인한 참가자가 행사를 알리면 관리자 「올라가기 기다리는 행사」에 들어간다.
-- 바로 공개되지 않고, 관리자가 올려야 캘린더에 보인다.
alter table private.event_candidates
  add column submitted_by uuid references public.profiles(id) on delete set null;
create index event_candidates_submitted_by on private.event_candidates(submitted_by)
  where submitted_by is not null;

create function private.submit_event(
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
  -- 한 사람이 확인 전 신청을 너무 많이 쌓지 못하게 한다.
  if (select pg_catalog.count(*) from private.event_candidates
      where submitted_by = owner_id and status = 'pending') >= 5 then
    raise check_violation using message = 'TOO_MANY_PENDING';
  end if;
  -- 같은 안내 링크가 이미 있으면(없앤 것 포함) 다시 넣지 않는다.
  insert into private.event_candidates
    (source, source_url, title, date, end_date, time, place, host, submitted_by)
  values ('community', url, pg_catalog.btrim(new_title), new_date, new_end_date,
    nullif(pg_catalog.btrim(new_time), ''), coalesce(pg_catalog.btrim(new_place), ''),
    coalesce(pg_catalog.btrim(new_host), ''), owner_id)
  on conflict (source_url) do nothing;
end;
$$;

create function public.submit_event(
  new_title text, new_date date, new_place text, new_host text,
  new_end_date date default null, new_time text default null, new_url text default null
)
returns void language sql security invoker set search_path = ''
begin atomic
  select private.submit_event(new_title, new_date, new_place, new_host, new_end_date,
    new_time, new_url);
end;

revoke all on function
  private.submit_event(text, date, text, text, date, text, text),
  public.submit_event(text, date, text, text, date, text, text)
from public, anon, authenticated;
grant execute on function
  private.submit_event(text, date, text, text, date, text, text),
  public.submit_event(text, date, text, text, date, text, text)
to authenticated;
