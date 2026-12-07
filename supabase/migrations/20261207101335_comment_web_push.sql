-- Subscriptions are scoped to a login session and disappear with that session.
create table private.comment_push_devices (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (
    length(endpoint) <= 2048 and endpoint ~ '^https://[a-z0-9-]+\.push\.apple\.com/[A-Za-z0-9_./~-]+$'
  ),
  p256dh text not null check (p256dh ~ '^B[A-Za-z0-9_-]{86}$'),
  auth_secret text not null check (auth_secret ~ '^[A-Za-z0-9_-]{22}$'),
  checked_at timestamptz not null default clock_timestamp()
);
create index comment_push_devices_recipient on private.comment_push_devices (recipient_id);
alter table private.comment_push_devices enable row level security;
revoke all on private.comment_push_devices from public, anon, authenticated, service_role;

create function private.comment_push_settings(
  action text, push_endpoint text, public_key text, auth_key text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  login_id uuid := (auth.jwt()->>'session_id')::uuid;
  profile_id uuid;
begin
  if action = 'status' then
    return exists (select 1 from private.comment_push_devices where session_id = login_id);
  elsif action = 'disable' then
    delete from private.comment_push_devices where session_id = login_id;
    return false;
  elsif action is distinct from 'enable' then
    raise exception 'Invalid push action';
  end if;

  select p.id into strict profile_id from public.profiles p
  join auth.sessions s on s.user_id = p.user_id and s.id = login_id
  where p.user_id = auth.uid() and not p.is_example;

  insert into private.comment_push_devices (session_id, recipient_id, endpoint, p256dh, auth_secret)
  values (login_id, profile_id, push_endpoint, public_key, auth_key)
  on conflict (session_id) do update
  set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth_secret = excluded.auth_secret,
      checked_at = excluded.checked_at;
  return true;
end;
$$;
revoke all on function private.comment_push_settings(text, text, text, text) from public, anon, authenticated;
grant execute on function private.comment_push_settings(text, text, text, text) to authenticated;

create function public.comment_push_settings(
  action text, push_endpoint text default null, public_key text default null, auth_key text default null
) returns boolean language sql security invoker set search_path = ''
begin atomic
  select private.comment_push_settings(action, push_endpoint, public_key, auth_key);
end;
revoke all on function public.comment_push_settings(text, text, text, text) from public, anon, authenticated;
grant execute on function public.comment_push_settings(text, text, text, text) to authenticated;

-- Claim a generic signal per device without adding delivery work to the comment transaction.
-- Best effort: delay the watermark to allow concurrent writes to commit; do not backfill stale activity.
create function private.claim_comment_push()
returns table (session_id uuid, endpoint text, p256dh text, auth_secret text)
language sql security definer set search_path = ''
begin atomic
  with candidates as (
    select d.session_id
    from private.comment_push_devices d
    where exists (
      select 1 from public.comment_notifications n
      where n.recipient_id = d.recipient_id and not n.is_read
        and n.created_at > greatest(d.checked_at, statement_timestamp() - interval '5 minutes')
        and n.created_at <= statement_timestamp() - interval '15 seconds'
    )
    order by d.checked_at, d.session_id
    limit 20
    for update of d skip locked
  )
  update private.comment_push_devices d
  set checked_at = statement_timestamp() - interval '15 seconds'
  from candidates c where d.session_id = c.session_id
  returning d.session_id, d.endpoint, d.p256dh, d.auth_secret;
end;
revoke all on function private.claim_comment_push() from public, anon, authenticated;
grant execute on function private.claim_comment_push() to service_role;

create function public.claim_comment_push()
returns table (session_id uuid, endpoint text, p256dh text, auth_secret text)
language sql security invoker set search_path = ''
begin atomic
  select * from private.claim_comment_push();
end;
revoke all on function public.claim_comment_push() from public, anon, authenticated;
grant execute on function public.claim_comment_push() to service_role;

create function private.remove_expired_comment_push(login_id uuid, old_endpoint text)
returns void language sql security definer set search_path = ''
begin atomic
  delete from private.comment_push_devices where session_id = login_id and endpoint = old_endpoint;
end;
revoke all on function private.remove_expired_comment_push(uuid, text) from public, anon, authenticated;
grant execute on function private.remove_expired_comment_push(uuid, text) to service_role;

create function public.remove_expired_comment_push(login_id uuid, old_endpoint text)
returns void language sql security invoker set search_path = ''
begin atomic
  select private.remove_expired_comment_push(login_id, old_endpoint);
end;
revoke all on function public.remove_expired_comment_push(uuid, text) from public, anon, authenticated;
grant execute on function public.remove_expired_comment_push(uuid, text) to service_role;
