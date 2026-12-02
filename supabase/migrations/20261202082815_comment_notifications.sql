create table public.comment_notifications (
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  comment_id uuid not null,
  star_id uuid not null,
  star_owner_id uuid not null,
  kind text not null check (kind in ('comment', 'reply')),
  created_at timestamptz not null,
  is_read boolean not null default false,
  primary key (comment_id, recipient_id),
  foreign key (star_id, comment_id) references public.comments(star_id, id) on delete cascade
);
create index comment_notifications_recipient_recent
  on public.comment_notifications(recipient_id, created_at desc, comment_id desc);

alter table public.comment_notifications enable row level security;
revoke all on table public.comment_notifications from public, anon, authenticated;
grant select, update (is_read) on table public.comment_notifications to authenticated;
create policy comment_notifications_select_own on public.comment_notifications
  for select to authenticated using (recipient_id = (select public.my_profile_id()));
create policy comment_notifications_update_own on public.comment_notifications
  for update to authenticated
  using (recipient_id = (select public.my_profile_id()))
  with check (recipient_id = (select public.my_profile_id()));

-- Only committed comments generate activity. A recipient gets at most one item per comment.
create function private.record_comment_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comment_notifications
    (recipient_id, comment_id, star_id, star_owner_id, kind, created_at)
  select p.id, new.id, new.star_id, s.profile_id,
    case when p.id = parent.profile_id then 'reply' else 'comment' end,
    new.created_at
  from public.stars s
  left join public.comments parent on parent.star_id = s.id and parent.id = new.parent_id
  join public.profiles p on p.id in (s.profile_id, parent.profile_id)
  where s.id = new.star_id and p.id <> new.profile_id and not p.is_example;
  return new;
end;
$$;
revoke all on function private.record_comment_notification() from public, anon, authenticated;
create trigger record_comment_notification after insert on public.comments
  for each row execute function private.record_comment_notification();
