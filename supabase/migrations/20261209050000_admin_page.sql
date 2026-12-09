-- 관리자 페이지(/admin). 관리자는 private.admins에 등록된 Auth 계정이다.
-- 계정과 비밀번호는 저장소에 두지 않는다. 운영자가 Dashboard에서 계정을 만든 뒤 한 줄로 등록한다.
--   insert into private.admins (user_id) select id from auth.users where email = '<관리자 이메일>';
create table private.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create function private.am_i_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = (select auth.uid()));
$$;

create function private.require_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.am_i_admin() then
    raise insufficient_privilege using message = 'NOT_ADMIN';
  end if;
end;
$$;

-- 올라가기 기다리는 행사. 크롤러(Actions, postgres 권한)와 앱의 행사 알리기가 여기 넣고,
-- 관리자가 「올리기」해야 public.events에 보인다. 없앤 후보도 지우지 않고 dismissed로 남겨
-- 크롤러가 같은 원문(source_url)을 다시 제안하지 못하게 한다.
create table private.event_candidates (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('crawler', 'community')),
  source_url text unique,
  title text not null,
  date date,
  end_date date check (end_date >= date),
  time text,
  place text not null default '',
  host text not null default '',
  description text not null default '',
  organizer_url text,
  -- public.events.link.thumbnailWebp와 같은 접두어 없는 base64 WebP.
  thumbnail_webp text,
  status text not null default 'pending' check (status in ('pending', 'published', 'dismissed')),
  event_id text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index event_candidates_pending on private.event_candidates(date) where status = 'pending';

-- 관리자가 내린 행사. 원래 행을 남겨 「되돌리기」로 다시 올릴 수 있다.
create table private.removed_events (
  event_id text primary key,
  source_url text,
  event jsonb not null,
  removed_at timestamptz not null default now()
);
create index removed_events_source_url on private.removed_events(source_url);

-- 내린 행사는 크롤러가 같은 id나 원문 주소로 다시 넣어도 조용히 건너뛴다.
create function private.skip_removed_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from private.removed_events r
    where r.event_id = new.id
       or (new.link ->> 'url' is not null and r.source_url = new.link ->> 'url')
  ) then
    return null;
  end if;
  return new;
end;
$$;
revoke all on function private.skip_removed_event() from public, anon, authenticated;
create trigger events_skip_removed before insert on public.events
  for each row execute function private.skip_removed_event();

-- 관리자가 지운 글·댓글 기록. 신고 행은 대상과 함께 지워지므로 여기 근거를 남긴다.
create table private.moderation_removals (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('star', 'comment')),
  body text not null,
  reasons text[] not null,
  removed_at timestamptz not null default now()
);
create index moderation_removals_profile on private.moderation_removals(profile_id);

create function private.event_link(url text, organizer_url text, thumbnail_webp text)
returns jsonb language sql immutable set search_path = '' as $$
  select case when nullif(pg_catalog.btrim(url), '') is null then null
    else pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'label', '행사 공지 보기', 'url', pg_catalog.btrim(url),
      'organizerUrl', organizer_url, 'thumbnailWebp', thumbnail_webp)) end;
$$;

create function private.admin_event_candidates()
returns table(
  id uuid, source text, source_url text, title text, date date, end_date date, "time" text,
  place text, host text, description text, organizer_url text, thumbnail_webp text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select c.id, c.source, c.source_url, c.title, c.date, c.end_date, c.time, c.place, c.host,
      c.description, c.organizer_url, c.thumbnail_webp, c.created_at
    from private.event_candidates c
    where c.status = 'pending'
    order by c.date nulls first, c.created_at;
end;
$$;

-- 관리자가 고친 값으로 올린다. 그대로 올릴 때는 화면이 후보 값을 그대로 보낸다.
create function private.admin_publish_candidate(
  candidate_id uuid, new_title text, new_date date, new_place text, new_host text,
  new_end_date date default null, new_time text default null, new_url text default null
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  candidate private.event_candidates;
  new_id text;
begin
  perform private.require_admin();
  if nullif(pg_catalog.btrim(new_title), '') is null or new_date is null then
    raise check_violation using message = 'TITLE_AND_DATE_REQUIRED';
  end if;
  select * into candidate from private.event_candidates where id = candidate_id for update;
  if not found or candidate.status <> 'pending' then
    raise no_data_found using message = 'CANDIDATE_NOT_PENDING';
  end if;
  new_id := 'candidate-' || candidate.id;
  -- 관리자가 직접 올리는 것이니 예전에 내린 같은 원문이어도 막지 않는다.
  delete from private.removed_events
    where event_id = new_id or source_url = nullif(pg_catalog.btrim(new_url), '');
  insert into public.events (id, title, date, end_date, time, place, host, description, link)
  values (new_id, pg_catalog.btrim(new_title), new_date, new_end_date,
    nullif(pg_catalog.btrim(new_time), ''), coalesce(pg_catalog.btrim(new_place), ''),
    coalesce(pg_catalog.btrim(new_host), ''), candidate.description,
    private.event_link(new_url, candidate.organizer_url, candidate.thumbnail_webp));
  update private.event_candidates
    set status = 'published', event_id = new_id, decided_at = now()
    where id = candidate.id;
  return new_id;
end;
$$;

create function private.admin_set_candidate_dismissed(candidate_id uuid, dismissed boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update private.event_candidates
    set status = case when dismissed then 'dismissed' else 'pending' end,
        decided_at = case when dismissed then now() end
    where id = candidate_id
      and status = case when dismissed then 'pending' else 'dismissed' end;
end;
$$;

-- 「행사 직접 추가」와 올라가 있는 행사 「수정」.
create function private.admin_save_event(
  new_title text, new_date date, new_place text, new_host text, target_id text default null,
  new_end_date date default null, new_time text default null, new_url text default null
)
returns text language plpgsql security definer set search_path = '' as $$
declare saved_id text;
begin
  perform private.require_admin();
  if nullif(pg_catalog.btrim(new_title), '') is null or new_date is null then
    raise check_violation using message = 'TITLE_AND_DATE_REQUIRED';
  end if;
  if target_id is null then
    insert into public.events (id, title, date, end_date, time, place, host, description, link)
    values ('admin-' || gen_random_uuid(), pg_catalog.btrim(new_title), new_date, new_end_date,
      nullif(pg_catalog.btrim(new_time), ''), coalesce(pg_catalog.btrim(new_place), ''),
      coalesce(pg_catalog.btrim(new_host), ''), '', private.event_link(new_url, null, null))
    returning id into saved_id;
  else
    update public.events e
      set title = pg_catalog.btrim(new_title), date = new_date, end_date = new_end_date,
          time = nullif(pg_catalog.btrim(new_time), ''),
          place = coalesce(pg_catalog.btrim(new_place), ''),
          host = coalesce(pg_catalog.btrim(new_host), ''),
          -- 주소만 바꾸고 썸네일·단체 링크는 지킨다.
          link = case when nullif(pg_catalog.btrim(new_url), '') is null then null
            else coalesce(e.link, '{"label": "행사 공지 보기"}'::jsonb)
              || pg_catalog.jsonb_build_object('url', pg_catalog.btrim(new_url)) end
      where e.id = target_id
      returning e.id into saved_id;
    if saved_id is null then raise no_data_found using message = 'EVENT_NOT_FOUND'; end if;
  end if;
  return saved_id;
end;
$$;

create function private.admin_remove_event(target_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare removed public.events;
begin
  perform private.require_admin();
  delete from public.events where id = target_id returning * into removed;
  if not found then return; end if;
  insert into private.removed_events (event_id, source_url, event)
  values (removed.id, removed.link ->> 'url', pg_catalog.to_jsonb(removed))
  on conflict (event_id) do update
    set source_url = excluded.source_url, event = excluded.event, removed_at = now();
end;
$$;

create function private.admin_restore_event(target_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare restored jsonb;
begin
  perform private.require_admin();
  delete from private.removed_events where event_id = target_id returning event into restored;
  if restored is null then return; end if;
  insert into public.events
  select * from pg_catalog.jsonb_populate_record(null::public.events, restored)
  on conflict (id) do nothing;
end;
$$;

-- 열린 신고를 대상(글·댓글)별로 묶는다.
create function private.admin_open_reports()
returns table(
  star_id uuid, comment_id uuid, reasons text[], report_count bigint, body text,
  details text[], author_id uuid, author_nickname text, author_removed_count bigint,
  last_reported_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    with grouped as (
      select r.star_id, r.comment_id,
        pg_catalog.array_agg(distinct r.reason) as reasons,
        pg_catalog.count(*) as report_count,
        (pg_catalog.array_agg(r.reported_body order by r.created_at desc))[1] as reported_body,
        pg_catalog.array_agg(r.details order by r.created_at desc)
          filter (where r.details is not null) as details,
        max(r.created_at) as last_reported_at
      from public.reports r
      where r.status = 'open'
      group by r.star_id, r.comment_id
    )
    select g.star_id, g.comment_id, g.reasons, g.report_count,
      coalesce(s.body, c.body, g.reported_body),
      coalesce(g.details, '{}'), p.id, p.nickname,
      (select pg_catalog.count(*) from private.moderation_removals m where m.profile_id = p.id),
      g.last_reported_at
    from grouped g
    left join public.stars s on s.id = g.star_id
    left join public.comments c on c.id = g.comment_id
    left join public.profiles p on p.id = coalesce(s.profile_id, c.profile_id)
    order by g.report_count desc, g.last_reported_at desc;
end;
$$;

-- remove = true: 글(또는 댓글)을 지우고 근거를 남긴다. 신고 행은 대상과 함께 지워진다.
-- remove = false: 「문제없음」으로 신고를 닫는다.
create function private.admin_resolve_reports(
  remove boolean, target_star uuid default null, target_comment uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  author uuid;
  target_body text;
  target_reasons text[];
  target public.comments;
begin
  perform private.require_admin();
  if pg_catalog.num_nonnulls(target_star, target_comment) <> 1 then
    raise invalid_parameter_value;
  end if;
  if not remove then
    update public.reports set status = 'dismissed'
      where status = 'open' and star_id is not distinct from target_star
        and comment_id is not distinct from target_comment;
    return;
  end if;
  select pg_catalog.array_agg(distinct reason) into target_reasons from public.reports
    where status = 'open' and star_id is not distinct from target_star
      and comment_id is not distinct from target_comment;
  if target_star is not null then
    delete from public.stars where id = target_star returning profile_id, body into author, target_body;
  else
    select * into target from public.comments where id = target_comment for update;
    if found then
      -- 답글은 남기고 한 단계 위로 붙인다(본인 삭제와 같다).
      update public.comments set parent_id = target.parent_id
        where star_id = target.star_id and parent_id = target.id;
      delete from public.comments where id = target.id;
      author := target.profile_id;
      target_body := target.body;
    end if;
  end if;
  if target_body is not null then
    insert into private.moderation_removals (profile_id, kind, body, reasons)
    values (author, case when target_star is null then 'comment' else 'star' end, target_body,
      coalesce(target_reasons, '{}'));
  end if;
end;
$$;

revoke all on function
  private.am_i_admin(), private.require_admin(),
  private.event_link(text, text, text),
  private.admin_event_candidates(),
  private.admin_publish_candidate(uuid, text, date, text, text, date, text, text),
  private.admin_set_candidate_dismissed(uuid, boolean),
  private.admin_save_event(text, date, text, text, text, date, text, text),
  private.admin_remove_event(text),
  private.admin_restore_event(text),
  private.admin_open_reports(),
  private.admin_resolve_reports(boolean, uuid, uuid)
from public, anon, authenticated;

-- 브라우저용 입구는 invoker 함수다. 관리자 확인은 private 쪽이 한다.
create function public.am_i_admin()
returns boolean language sql stable security invoker set search_path = ''
begin atomic
  select private.am_i_admin();
end;

create function public.admin_event_candidates()
returns table(
  id uuid, source text, source_url text, title text, date date, end_date date, "time" text,
  place text, host text, description text, organizer_url text, thumbnail_webp text,
  created_at timestamptz
)
language sql stable security invoker set search_path = ''
begin atomic
  select * from private.admin_event_candidates();
end;

create function public.admin_publish_candidate(
  candidate_id uuid, new_title text, new_date date, new_place text, new_host text,
  new_end_date date default null, new_time text default null, new_url text default null
)
returns text language sql security invoker set search_path = ''
begin atomic
  select private.admin_publish_candidate(candidate_id, new_title, new_date, new_place, new_host,
    new_end_date, new_time, new_url);
end;

create function public.admin_set_candidate_dismissed(candidate_id uuid, dismissed boolean)
returns void language sql security invoker set search_path = ''
begin atomic
  select private.admin_set_candidate_dismissed(candidate_id, dismissed);
end;

create function public.admin_save_event(
  new_title text, new_date date, new_place text, new_host text, target_id text default null,
  new_end_date date default null, new_time text default null, new_url text default null
)
returns text language sql security invoker set search_path = ''
begin atomic
  select private.admin_save_event(new_title, new_date, new_place, new_host, target_id,
    new_end_date, new_time, new_url);
end;

create function public.admin_remove_event(target_id text)
returns void language sql security invoker set search_path = ''
begin atomic
  select private.admin_remove_event(target_id);
end;

create function public.admin_restore_event(target_id text)
returns void language sql security invoker set search_path = ''
begin atomic
  select private.admin_restore_event(target_id);
end;

create function public.admin_open_reports()
returns table(
  star_id uuid, comment_id uuid, reasons text[], report_count bigint, body text,
  details text[], author_id uuid, author_nickname text, author_removed_count bigint,
  last_reported_at timestamptz
)
language sql stable security invoker set search_path = ''
begin atomic
  select * from private.admin_open_reports();
end;

create function public.admin_resolve_reports(
  remove boolean, target_star uuid default null, target_comment uuid default null
)
returns void language sql security invoker set search_path = ''
begin atomic
  select private.admin_resolve_reports(remove, target_star, target_comment);
end;

revoke all on function
  public.am_i_admin(),
  public.admin_event_candidates(),
  public.admin_publish_candidate(uuid, text, date, text, text, date, text, text),
  public.admin_set_candidate_dismissed(uuid, boolean),
  public.admin_save_event(text, date, text, text, text, date, text, text),
  public.admin_remove_event(text),
  public.admin_restore_event(text),
  public.admin_open_reports(),
  public.admin_resolve_reports(boolean, uuid, uuid)
from public, anon, authenticated;

grant execute on function
  private.am_i_admin(), private.require_admin(),
  private.admin_event_candidates(),
  private.admin_publish_candidate(uuid, text, date, text, text, date, text, text),
  private.admin_set_candidate_dismissed(uuid, boolean),
  private.admin_save_event(text, date, text, text, text, date, text, text),
  private.admin_remove_event(text),
  private.admin_restore_event(text),
  private.admin_open_reports(),
  private.admin_resolve_reports(boolean, uuid, uuid),
  public.am_i_admin(),
  public.admin_event_candidates(),
  public.admin_publish_candidate(uuid, text, date, text, text, date, text, text),
  public.admin_set_candidate_dismissed(uuid, boolean),
  public.admin_save_event(text, date, text, text, text, date, text, text),
  public.admin_remove_event(text),
  public.admin_restore_event(text),
  public.admin_open_reports(),
  public.admin_resolve_reports(boolean, uuid, uuid)
to authenticated;
