create table private.moderation_request_windows (
  user_id uuid primary key references auth.users(id) on delete cascade,
  attempts timestamptz[] not null default '{}'
);
revoke all on private.moderation_request_windows from public, anon, authenticated;

-- Reserve one model attempt or return the number of seconds before another can start.
-- The per-account lock is held only inside this RPC, never during an external request.
create function private.reserve_moderation_request()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := (select auth.uid());
  recent timestamptz[];
  checked_at timestamptz;
  minute_count bigint;
  minute_first timestamptz;
  retry_at timestamptz;
begin
  if caller is null then
    raise insufficient_privilege;
  end if;

  insert into private.moderation_request_windows (user_id) values (caller)
    on conflict (user_id) do nothing;
  select w.attempts into recent from private.moderation_request_windows w
    where w.user_id = caller for update;
  checked_at := pg_catalog.clock_timestamp();

  select coalesce(array_agg(attempted_at order by attempted_at), '{}'),
    count(*) filter (where attempted_at > checked_at - interval '1 minute'),
    min(attempted_at) filter (where attempted_at > checked_at - interval '1 minute')
  into recent, minute_count, minute_first
  from pg_catalog.unnest(recent) as t(attempted_at)
  where attempted_at > checked_at - interval '1 hour';

  if minute_count >= 12 then
    retry_at := minute_first + interval '1 minute';
  end if;
  if cardinality(recent) >= 120 then
    retry_at := greatest(retry_at, recent[1] + interval '1 hour');
  end if;
  if retry_at is not null then
    return ceil(extract(epoch from retry_at - checked_at))::integer;
  end if;

  update private.moderation_request_windows
    set attempts = array_append(recent, checked_at) where user_id = caller;
  return 0;
end;
$$;

create function public.reserve_moderation_request()
returns integer language sql security invoker set search_path = ''
begin atomic
  select private.reserve_moderation_request();
end;

revoke all on function private.reserve_moderation_request(), public.reserve_moderation_request()
  from public, anon, authenticated;
grant execute on function private.reserve_moderation_request(), public.reserve_moderation_request()
  to authenticated;
