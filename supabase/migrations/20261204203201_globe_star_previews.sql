-- Keep every profile in the globe roster, even if it has no readable post.
create view public.globe_profiles with (security_invoker = true) as
select p.id, p.nickname, latest.id as star_id, latest.preview as star_preview
from public.profiles p
left join lateral (
  select s.id, split_part(s.body, E'\n', 1) as preview
  from public.stars s
  where s.profile_id = p.id
  order by s.created_at desc, s.id desc
  limit 1
) latest on true;

revoke all on public.globe_profiles from public, anon, authenticated;
grant select on public.globe_profiles to anon, authenticated;
