create table public.friendships (
  requester_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (requester_id, recipient_id),
  check (requester_id <> recipient_id)
);
-- Crossed requests share one pair; only an explicit acceptance creates a friendship.
create unique index friendships_pair on public.friendships
  (least(requester_id, recipient_id), greatest(requester_id, recipient_id));
create index friendships_recipient on public.friendships (recipient_id);

alter table public.friendships enable row level security;
revoke all on public.friendships from public, anon, authenticated;
grant select on public.friendships to authenticated;
create policy friendships_participants on public.friendships for select to authenticated
  using (requester_id = (select public.my_profile_id()) or recipient_id = (select public.my_profile_id()));

create function private.change_friendship(other_id uuid, action text) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_active_profile();
begin
  if other_id is null or actor = other_id then
    raise exception 'Invalid friend target' using errcode = '22023';
  end if;
  case action
    when 'request' then
      if not exists (select 1 from public.profiles where id = other_id and user_id is not null)
         or exists (select 1 from private.account_controls where profile_id = other_id and suspended) then
        raise exception 'Invalid friend target' using errcode = '22023';
      end if;
      insert into public.friendships (requester_id, recipient_id) values (actor, other_id)
        on conflict do nothing;
    when 'accept' then
      update public.friendships set accepted_at = now()
        where requester_id = other_id and recipient_id = actor and accepted_at is null
        and not exists (select 1 from private.account_controls where profile_id = other_id and suspended);
      if not found then raise exception 'No pending request' using errcode = '22023'; end if;
    when 'cancel' then
      delete from public.friendships where requester_id = actor and recipient_id = other_id and accepted_at is null;
    when 'decline' then
      delete from public.friendships where requester_id = other_id and recipient_id = actor and accepted_at is null;
    when 'remove' then
      delete from public.friendships where accepted_at is not null and
        ((requester_id = actor and recipient_id = other_id) or (requester_id = other_id and recipient_id = actor));
    else
      raise exception 'Invalid friend action' using errcode = '22023';
  end case;
end;
$$;

-- Bind the private function at definition time; the Data API only exposes the invoker wrapper.
create function public.change_friendship(other_id uuid, action text) returns void
language sql security invoker set search_path = ''
begin atomic
  select private.change_friendship(other_id, action);
end;
revoke all on function private.change_friendship(uuid, text), public.change_friendship(uuid, text)
  from public, anon, authenticated;
grant execute on function private.change_friendship(uuid, text), public.change_friendship(uuid, text)
  to authenticated;

create function public.my_friendships() returns table (profile_id uuid, nickname text, state text)
language sql stable security invoker set search_path = '' as $$
  with viewer as (select public.my_profile_id() as id)
  select p.id, p.nickname, case
    when f.accepted_at is not null then 'friend'
    when f.requester_id = viewer.id then 'outgoing'
    else 'incoming' end
  from viewer
  join public.friendships f on f.requester_id = viewer.id or f.recipient_id = viewer.id
  join public.profiles p on p.id = case when f.requester_id = viewer.id then f.recipient_id else f.requester_id end
  order by f.requested_at desc, p.id;
$$;
revoke all on function public.my_friendships() from public, anon, authenticated;
grant execute on function public.my_friendships() to authenticated;

create or replace function public.my_globe_links() returns uuid[]
language sql stable security invoker set search_path = '' as $$
  with viewer as (select public.my_profile_id() as id)
  select array(
    select case when f.requester_id = viewer.id then f.recipient_id else f.requester_id end
    from viewer
    join public.friendships f on f.requester_id = viewer.id or f.recipient_id = viewer.id
    where f.accepted_at is not null
  );
$$;
