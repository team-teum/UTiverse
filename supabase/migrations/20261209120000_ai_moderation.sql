-- AI 글 검사.
-- 브라우저는 저장 직전에 Worker(/api/moderate)에 글을 보내고, Worker가 gpt-5-nano 판정을 서명한 토큰을
-- 돌려준다. 저장 요청은 그 토큰을 x-utiverse-moderation 헤더로 보내고, 아래 트리거가 서명·글·사용자를
-- 확인한다. 걸린 별·댓글은 held = true로 저장되어 쓴 사람만 보고, 관리자가 공개하거나 지운다.
-- 닉네임·한 줄 소개는 걸리면 Worker가 토큰을 주지 않으므로 저장되지 않는다.
-- 서명 키가 하나도 없으면(로컬·CI) 검사를 건너뛴다. 배포 CI가 키를 넣는다.

create table private.moderation_keys (
  key text primary key check (char_length(key) >= 32),
  created_at timestamptz not null default now()
);
revoke all on table private.moderation_keys from public, anon, authenticated;

alter table public.stars
  add column held boolean not null default false,
  add column held_category text;
alter table public.comments
  add column held boolean not null default false,
  add column held_category text;
create index stars_held on public.stars(created_at) where held;
create index comments_held on public.comments(created_at) where held;

-- 보류된 글은 쓴 사람만 본다(anon은 my_profile_id를 실행할 수 없어 정책을 나눈다). held 칸은 insert 권한이 없어 브라우저가 직접 정할 수 없다.
drop policy stars_read on public.stars;
create policy stars_read on public.stars for select to anon using (not held);
create policy stars_read_own_held on public.stars for select to authenticated
  using (not held or profile_id = (select public.my_profile_id()));
drop policy comments_read on public.comments;
create policy comments_read on public.comments for select to anon using (not held);
create policy comments_read_own_held on public.comments for select to authenticated
  using (not held or profile_id = (select public.my_profile_id()));

-- 공백 문자를 모두 빼고 해시한다(브라우저·Worker·DB의 trim 차이를 없앤다). Worker와 같은 규칙.
create function private.moderation_hash(content text)
returns text language sql immutable set search_path = '' as $$
  select pg_catalog.encode(extensions.digest(
    pg_catalog.regexp_replace(coalesce(content, ''), '[ \t\n\r\f\v]', '', 'g'), 'sha256'), 'hex');
$$;

-- PostgREST 요청이면 토큰을 확인해 판정('allow' | 'hold')과 범주를 돌려준다.
-- 운영자 SQL처럼 요청 헤더가 없거나, 키가 없으면 null(검사 안 함).
create function private.moderation_verdict(surface text, content text, out verdict text, out category text)
language plpgsql stable security definer set search_path = '' as $$
declare
  headers jsonb := nullif(pg_catalog.current_setting('request.headers', true), '')::jsonb;
  token text;
  payload_b64 text;
  payload jsonb;
begin
  if headers is null or not exists (select 1 from private.moderation_keys) then
    return;
  end if;
  token := headers ->> 'x-utiverse-moderation';
  if token is null or token !~ '^[A-Za-z0-9_-]+\.[0-9a-f]{64}$' then
    raise exception 'moderation token required' using errcode = 'UT001';
  end if;
  payload_b64 := pg_catalog.split_part(token, '.', 1);
  if not exists (
    select 1 from private.moderation_keys k
    where pg_catalog.encode(extensions.hmac(payload_b64, k.key, 'sha256'), 'hex')
      = pg_catalog.split_part(token, '.', 2)
  ) then
    raise exception 'moderation token invalid' using errcode = 'UT001';
  end if;
  payload_b64 := pg_catalog.translate(payload_b64, '-_', '+/');
  payload_b64 := payload_b64 || pg_catalog.repeat('=', (4 - pg_catalog.length(payload_b64) % 4) % 4);
  payload := pg_catalog.convert_from(pg_catalog.decode(payload_b64, 'base64'), 'UTF8')::jsonb;
  if payload ->> 'u' is distinct from (select auth.uid())::text
     or payload ->> 's' is distinct from surface
     or payload ->> 'h' is distinct from private.moderation_hash(content)
     or (payload ->> 'e')::bigint < extract(epoch from pg_catalog.now())
     or payload ->> 'v' not in ('allow', 'hold') then
    raise exception 'moderation token mismatch' using errcode = 'UT001';
  end if;
  verdict := payload ->> 'v';
  category := payload ->> 'c';
end;
$$;

create function private.moderate_post()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  result record;
begin
  if tg_op = 'UPDATE' and new.body is not distinct from old.body then
    return new;
  end if;
  select * into result
    from private.moderation_verdict(case tg_table_name when 'stars' then 'star' else 'comment' end, new.body);
  if result.verdict is null then
    return new;
  end if;
  if result.verdict = 'hold' then
    -- 고친 글이 걸리면 저장하지 않는다(브라우저가 고쳐 쓰라고 안내한다).
    if tg_op = 'UPDATE' then
      raise exception 'moderation hold on edit' using errcode = 'UT002';
    end if;
    new.held := true;
    new.held_category := result.category;
  end if;
  return new;
end;
$$;

create trigger moderate_star before insert or update of body on public.stars
  for each row execute function private.moderate_post();
create trigger moderate_comment before insert or update of body on public.comments
  for each row execute function private.moderate_post();

create function private.moderate_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  result record;
begin
  if new.nickname is not distinct from old.nickname and new.tagline is not distinct from old.tagline then
    return new;
  end if;
  select * into result from private.moderation_verdict('profile',
    coalesce(new.nickname, '') || pg_catalog.chr(31) || coalesce(new.tagline, ''));
  if result.verdict = 'hold' then
    raise exception 'moderation rejected profile' using errcode = 'UT002';
  end if;
  return new;
end;
$$;

create trigger moderate_profile before update of nickname, tagline on public.profiles
  for each row execute function private.moderate_profile();

revoke all on function
  private.moderation_hash(text),
  private.moderation_verdict(text, text),
  private.moderate_post(),
  private.moderate_profile()
from public, anon, authenticated;

-- 랜덤 탐험 카드의 최신 별에서 보류 글을 뺀다.
create or replace function private.random_cards(card_count int)
returns table(id uuid, nickname text, tagline text, is_example boolean, look jsonb, latest_star text)
language sql volatile security definer set search_path = '' as $$
  select p.id, p.nickname, p.tagline, p.is_example, p.look,
    (select split_part(s.body, E'\n', 1) from public.stars s where s.profile_id = p.id and not s.held
     order by s.created_at desc, s.id desc limit 1)
  from (select x.id, x.nickname, x.tagline, x.is_example, x.look from public.profiles x
    where x.id is distinct from (select public.my_profile_id())
    order by random() limit greatest(0, least(coalesce(card_count, 0), 4))) p;
$$;

-- 보류 댓글은 알림을 만들지 않고, 관리자가 공개할 때 만든다.
create or replace function private.record_comment_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.held or (tg_op = 'UPDATE' and not old.held) then
    return new;
  end if;
  insert into public.comment_notifications
    (recipient_id, comment_id, star_id, kind, created_at)
  select p.id, new.id, new.star_id,
    case when p.id = parent.profile_id then 'reply' else 'comment' end,
    new.created_at
  from public.stars s
  left join public.comments parent on parent.star_id = s.id and parent.id = new.parent_id
  join public.profiles p on p.id in (s.profile_id, parent.profile_id)
  where s.id = new.star_id and p.id <> new.profile_id and not p.is_example
  on conflict do nothing;
  return new;
end;
$$;
drop trigger record_comment_notification on public.comments;
create trigger record_comment_notification after insert or update of held on public.comments
  for each row execute function private.record_comment_notification();

-- 관리자: AI가 걸러낸 글 목록과 공개/지우기.
create function private.admin_held_posts()
returns table(
  star_id uuid, comment_id uuid, body text, category text, created_at timestamptz,
  author_id uuid, author_nickname text, author_removed_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select h.star_id, h.comment_id, h.body, h.category, h.created_at, p.id, p.nickname,
      (select pg_catalog.count(*) from private.moderation_removals m where m.profile_id = p.id)
    from (
      select s.id as star_id, null::uuid as comment_id, s.body, s.held_category as category,
        s.created_at, s.profile_id
      from public.stars s where s.held
      union all
      select null, c.id, c.body, c.held_category, c.created_at, c.profile_id
      from public.comments c where c.held
    ) h
    left join public.profiles p on p.id = h.profile_id
    order by h.created_at;
end;
$$;

-- publish = true: 공개한다. false: 지우고 근거를 남긴다(신고 처리와 같은 방식).
create function private.admin_resolve_held(
  publish boolean, target_star uuid default null, target_comment uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  author uuid;
  target_body text;
  target_category text;
  target public.comments;
begin
  perform private.require_admin();
  if pg_catalog.num_nonnulls(target_star, target_comment) <> 1 or publish is null then
    raise invalid_parameter_value;
  end if;
  if publish then
    update public.stars set held = false, held_category = null where id = target_star and held;
    update public.comments set held = false, held_category = null where id = target_comment and held;
    return;
  end if;
  if target_star is not null then
    delete from public.stars where id = target_star and held
      returning profile_id, body, held_category into author, target_body, target_category;
  else
    select * into target from public.comments where id = target_comment and held for update;
    if found then
      update public.comments set parent_id = target.parent_id
        where star_id = target.star_id and parent_id = target.id;
      delete from public.comments where id = target.id;
      author := target.profile_id;
      target_body := target.body;
      target_category := target.held_category;
    end if;
  end if;
  if target_body is not null then
    insert into private.moderation_removals (profile_id, kind, body, reasons)
    values (author, case when target_star is null then 'comment' else 'star' end, target_body,
      array['AI: ' || coalesce(target_category, '기타')]);
  end if;
end;
$$;

revoke all on function
  private.admin_held_posts(),
  private.admin_resolve_held(boolean, uuid, uuid)
from public, anon, authenticated;

create function public.admin_held_posts()
returns table(
  star_id uuid, comment_id uuid, body text, category text, created_at timestamptz,
  author_id uuid, author_nickname text, author_removed_count bigint
)
language sql stable security invoker set search_path = ''
begin atomic
  select * from private.admin_held_posts();
end;

create function public.admin_resolve_held(
  publish boolean, target_star uuid default null, target_comment uuid default null
)
returns void language sql security invoker set search_path = ''
begin atomic
  select private.admin_resolve_held(publish, target_star, target_comment);
end;

revoke all on function
  public.admin_held_posts(),
  public.admin_resolve_held(boolean, uuid, uuid)
from public, anon, authenticated;
grant execute on function
  private.admin_held_posts(),
  private.admin_resolve_held(boolean, uuid, uuid),
  public.admin_held_posts(),
  public.admin_resolve_held(boolean, uuid, uuid)
to authenticated;
