alter table public.stars add column edited_at timestamptz;
alter table public.comments add column edited_at timestamptz;

-- No client UPDATE grant: the caller can change only their own body, and the
-- database sets the edit time. The existing body constraints still apply.
create function public.update_own_star(target_id uuid, new_body text)
returns table (body text, edited_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := private.require_active_profile();
begin
  return query
    update public.stars as star
    set body = pg_catalog.btrim(new_body),
        edited_at = case when star.body is distinct from pg_catalog.btrim(new_body)
                         then pg_catalog.now() else star.edited_at end
    where star.id = target_id and star.profile_id = owner_id
    returning star.body, star.edited_at;
  if not found then raise insufficient_privilege; end if;
end;
$$;
revoke all on function public.update_own_star(uuid, text) from public, anon, authenticated;
grant execute on function public.update_own_star(uuid, text) to authenticated;

create function public.update_own_comment(target_id uuid, new_body text)
returns table (body text, edited_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := private.require_active_profile();
begin
  return query
    update public.comments as comment
    set body = pg_catalog.btrim(new_body),
        edited_at = case when comment.body is distinct from pg_catalog.btrim(new_body)
                         then pg_catalog.now() else comment.edited_at end
    where comment.id = target_id and comment.profile_id = owner_id
    returning comment.body, comment.edited_at;
  if not found then raise insufficient_privilege; end if;
end;
$$;
revoke all on function public.update_own_comment(uuid, text) from public, anon, authenticated;
grant execute on function public.update_own_comment(uuid, text) to authenticated;

-- The API's column-level SELECT grant deliberately excludes this evidence.
-- Keep the first report's text; don't reconstruct historical reports from current content.
alter table public.reports add column reported_body text;
create or replace function public.submit_report(target_star uuid, target_comment uuid, report_reason text)
returns void language sql security definer set search_path = '' as $$
  insert into public.reports (reporter_id, star_id, comment_id, reason, reported_body)
  values (private.require_active_profile(), target_star, target_comment, report_reason,
    case when target_star is not null
         then (select s.body from public.stars s where s.id = target_star)
         else (select c.body from public.comments c where c.id = target_comment) end)
  on conflict do nothing;
$$;
