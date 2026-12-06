-- Keep privileged implementations out of the Data API schemas. Parsed SQL
-- bodies bind the private functions without granting browser roles schema USAGE.
-- ALTER preserves the existing function OIDs used by RLS policies and triggers.
alter function public.complete_my_tutorial() set schema private;
create function public.complete_my_tutorial()
returns void
language sql security invoker set search_path = ''
begin atomic
  select private.complete_my_tutorial();
end;

alter function public.delete_my_location() set schema private;
create function public.delete_my_location()
returns void
language sql security invoker set search_path = ''
begin atomic
  select private.delete_my_location();
end;

alter function public.delete_own_comment(uuid) set schema private;
create function public.delete_own_comment(target_id uuid)
returns void
language sql security invoker set search_path = ''
begin atomic
  select private.delete_own_comment(target_id);
end;

alter function public.my_identity() set schema private;
create function public.my_identity()
returns table(ids text[], other text, visible boolean)
language sql stable security invoker set search_path = ''
begin atomic
  select * from private.my_identity();
end;

alter function public.my_location() set schema private;
create function public.my_location()
returns table(sido text, sigungu text, visible boolean)
language sql stable security invoker set search_path = ''
begin atomic
  select * from private.my_location();
end;

alter function public.my_profile_id() set schema private;
create function public.my_profile_id()
returns uuid
language sql stable security invoker set search_path = ''
begin atomic
  select private.my_profile_id();
end;

alter function public.my_tutorial_done() set schema private;
create function public.my_tutorial_done()
returns boolean
language sql stable security invoker set search_path = ''
begin atomic
  select private.my_tutorial_done();
end;

alter function public.nearby_profiles() set schema private;
create function public.nearby_profiles()
returns table(id uuid, nickname text, tagline text, is_example boolean, look jsonb, tier text)
language sql security invoker set search_path = ''
begin atomic
  select * from private.nearby_profiles();
end;

alter function public.public_identities(uuid[]) set schema private;
create function public.public_identities(profile_ids uuid[])
returns table(profile_id uuid, ids text[], other text)
language sql stable security invoker set search_path = ''
begin atomic
  select * from private.public_identities(profile_ids);
end;

alter function public.random_cards(integer) set schema private;
create function public.random_cards(card_count integer)
returns table(id uuid, nickname text, tagline text, is_example boolean, look jsonb, latest_star text)
language sql security invoker set search_path = ''
begin atomic
  select * from private.random_cards(card_count);
end;

alter function public.record_star_view(uuid, uuid, uuid) set schema private;
create function public.record_star_view(target_id uuid, visit_id uuid, session_id uuid)
returns bigint
language sql strict security invoker set search_path = ''
begin atomic
  select case when exists (select 1 from public.stars where id = target_id)
    then private.record_star_view(target_id, visit_id, session_id)
  end;
end;

alter function public.save_my_identity(text[], text, boolean) set schema private;
create function public.save_my_identity(identity_ids text[], identity_other text, show_identity boolean)
returns void
language sql security invoker set search_path = ''
begin atomic
  select private.save_my_identity(identity_ids, identity_other, show_identity);
end;

alter function public.save_my_location(text, text, boolean) set schema private;
create function public.save_my_location(region_sido text, region_sigungu text, share_location boolean)
returns void
language sql security invoker set search_path = ''
begin atomic
  select private.save_my_location(region_sido, region_sigungu, share_location);
end;

alter function public.share_my_location(boolean) set schema private;
create function public.share_my_location(share_location boolean)
returns void
language sql security invoker set search_path = ''
begin atomic
  select private.share_my_location(share_location);
end;

alter function public.similar_profiles() set schema private;
create function public.similar_profiles()
returns table(id uuid, nickname text, tagline text, is_example boolean, look jsonb, ids text[], other text, shared text[], all_match boolean)
language sql security invoker set search_path = ''
begin atomic
  select * from private.similar_profiles();
end;

alter function public.star_reaction_summary(uuid) set schema private;
create function public.star_reaction_summary(target_id uuid)
returns table(kind text, total bigint, mine boolean)
language sql stable security invoker set search_path = ''
begin atomic
  select * from private.star_reaction_summary(target_id);
end;

alter function public.submit_report(uuid, uuid, text, text) set schema private;
create function public.submit_report(target_star uuid, target_comment uuid, report_reason text, report_details text default null)
returns void
language sql security invoker set search_path = ''
begin atomic
  select private.submit_report(target_star, target_comment, report_reason, report_details);
end;

alter function public.toggle_my_bookmark(text) set schema private;
create function public.toggle_my_bookmark(target_id text)
returns void
language sql security invoker set search_path = ''
begin atomic
  select private.toggle_my_bookmark(target_id);
end;

alter function public.toggle_own_reaction(uuid, text) set schema private;
create function public.toggle_own_reaction(target_id uuid, reaction_kind text)
returns void
language sql security invoker set search_path = ''
begin atomic
  select private.toggle_own_reaction(target_id, reaction_kind);
end;

alter function public.update_own_comment(uuid, text) set schema private;
create function public.update_own_comment(target_id uuid, new_body text)
returns table(body text, edited_at timestamp with time zone)
language sql security invoker set search_path = ''
begin atomic
  select * from private.update_own_comment(target_id, new_body);
end;

alter function public.update_own_star(uuid, text) set schema private;
create function public.update_own_star(target_id uuid, new_body text)
returns table(body text, edited_at timestamp with time zone)
language sql security invoker set search_path = ''
begin atomic
  select * from private.update_own_star(target_id, new_body);
end;

revoke all on function
  private.complete_my_tutorial(),
  public.complete_my_tutorial(),
  private.delete_my_location(),
  public.delete_my_location(),
  private.delete_own_comment(uuid),
  public.delete_own_comment(uuid),
  private.my_identity(),
  public.my_identity(),
  private.my_location(),
  public.my_location(),
  private.my_profile_id(),
  public.my_profile_id(),
  private.my_tutorial_done(),
  public.my_tutorial_done(),
  private.nearby_profiles(),
  public.nearby_profiles(),
  private.public_identities(uuid[]),
  public.public_identities(uuid[]),
  private.random_cards(integer),
  public.random_cards(integer),
  private.record_star_view(uuid, uuid, uuid),
  public.record_star_view(uuid, uuid, uuid),
  private.save_my_identity(text[], text, boolean),
  public.save_my_identity(text[], text, boolean),
  private.save_my_location(text, text, boolean),
  public.save_my_location(text, text, boolean),
  private.share_my_location(boolean),
  public.share_my_location(boolean),
  private.similar_profiles(),
  public.similar_profiles(),
  private.star_reaction_summary(uuid),
  public.star_reaction_summary(uuid),
  private.submit_report(uuid, uuid, text, text),
  public.submit_report(uuid, uuid, text, text),
  private.toggle_my_bookmark(text),
  public.toggle_my_bookmark(text),
  private.toggle_own_reaction(uuid, text),
  public.toggle_own_reaction(uuid, text),
  private.update_own_comment(uuid, text),
  public.update_own_comment(uuid, text),
  private.update_own_star(uuid, text),
  public.update_own_star(uuid, text)
from public, anon, authenticated;

grant execute on function
  private.public_identities(uuid[]),
  public.public_identities(uuid[]),
  private.random_cards(integer),
  public.random_cards(integer),
  private.record_star_view(uuid, uuid, uuid),
  public.record_star_view(uuid, uuid, uuid),
  private.star_reaction_summary(uuid),
  public.star_reaction_summary(uuid)
to anon, authenticated;

grant execute on function
  private.complete_my_tutorial(),
  public.complete_my_tutorial(),
  private.delete_my_location(),
  public.delete_my_location(),
  private.delete_own_comment(uuid),
  public.delete_own_comment(uuid),
  private.my_identity(),
  public.my_identity(),
  private.my_location(),
  public.my_location(),
  private.my_profile_id(),
  public.my_profile_id(),
  private.my_tutorial_done(),
  public.my_tutorial_done(),
  private.nearby_profiles(),
  public.nearby_profiles(),
  private.save_my_identity(text[], text, boolean),
  public.save_my_identity(text[], text, boolean),
  private.save_my_location(text, text, boolean),
  public.save_my_location(text, text, boolean),
  private.share_my_location(boolean),
  public.share_my_location(boolean),
  private.similar_profiles(),
  public.similar_profiles(),
  private.submit_report(uuid, uuid, text, text),
  public.submit_report(uuid, uuid, text, text),
  private.toggle_my_bookmark(text),
  public.toggle_my_bookmark(text),
  private.toggle_own_reaction(uuid, text),
  public.toggle_own_reaction(uuid, text),
  private.update_own_comment(uuid, text),
  public.update_own_comment(uuid, text),
  private.update_own_star(uuid, text),
  public.update_own_star(uuid, text)
to authenticated;

-- Hosted projects may have Supabase's DDL event-trigger function. Only DDL
-- needs it; revoking browser EXECUTE leaves the existing event trigger enabled.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
