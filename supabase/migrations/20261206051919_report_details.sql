alter table public.reports
  drop constraint reports_reason_check,
  add constraint reports_reason_check check (reason in (
    '괴롭힘·혐오', '성적 괴롭힘·그루밍', '개인정보 노출', '위협·폭력 조장', '스팸', '기타'
  )),
  add column details text check (pg_catalog.char_length(details) between 1 and 500);

-- The existing SELECT grant lists columns explicitly and excludes details.
-- A default keeps existing browser builds able to submit without a note.
drop function public.submit_report(uuid, uuid, text);
create function public.submit_report(
  target_star uuid, target_comment uuid, report_reason text, report_details text default null
)
returns void language sql security definer set search_path = '' as $$
  insert into public.reports (reporter_id, star_id, comment_id, reason, reported_body, details)
  values (private.require_active_profile(), target_star, target_comment, report_reason,
    case when target_star is not null
         then (select s.body from public.stars s where s.id = target_star)
         else (select c.body from public.comments c where c.id = target_comment) end,
    nullif(pg_catalog.btrim(report_details, E' \t\n\r'), ''))
  on conflict do nothing;
$$;
revoke all on function public.submit_report(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.submit_report(uuid, uuid, text, text) to authenticated;
