-- Notification destinations now use the comment's star relationship.
create or replace function private.record_comment_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comment_notifications
    (recipient_id, comment_id, star_id, kind, created_at)
  select p.id, new.id, new.star_id,
    case when p.id = parent.profile_id then 'reply' else 'comment' end,
    new.created_at
  from public.stars s
  left join public.comments parent on parent.star_id = s.id and parent.id = new.parent_id
  join public.profiles p on p.id in (s.profile_id, parent.profile_id)
  where s.id = new.star_id and p.id <> new.profile_id and not p.is_example;
  return new;
end;
$$;

alter table public.comment_notifications drop column star_owner_id;
