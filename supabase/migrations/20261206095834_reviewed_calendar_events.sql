-- Reviewed against the organizer's public announcements, not the crawler's raw digest.
insert into public.events (id, title, date, place, host, description, link)
values
  ('chingusai-677012', '2026 친구사이 굿바이 송년회', '2026-12-12', '', '친구사이', '',
   jsonb_build_object('label', '행사 공지 보기', 'url', 'https://chingusai.net/xe/subscription/677012',
     'organizerUrl', 'https://chingusai.net/xe/')),
  ('chingusai-676954', '[RUN/OUT] 정치인을 이해하기', '2026-12-15', '', '친구사이', '',
   jsonb_build_object('label', '행사 공지 보기', 'url', 'https://chingusai.net/xe/subscription/676954',
     'organizerUrl', 'https://chingusai.net/xe/'));
