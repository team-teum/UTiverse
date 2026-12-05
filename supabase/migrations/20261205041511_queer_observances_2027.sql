-- Confirmed all-day observances, not rehearsal fixtures or scheduled gatherings.
insert into public.events (id, title, date, place, host, description, tags, link, is_example)
select id, title, date, '세계 곳곳', '국제 기념일', description, array['기념일'], link, false
from (values
  ('tdov-2027', '국제 트랜스젠더 가시성의 날 (TDoV)', date '2027-03-31',
   '트랜스젠더가 지금 여기 함께 살아가고 있다는 것을 드러내고 축하하는 날이에요.',
   null),
  ('lesbian-visibility-2027', '레즈비언 가시성의 날', date '2027-04-26',
   '레즈비언의 다양한 삶과 이야기를 함께 나누고 축하하는 날이에요.',
   null),
  ('idahobit-2027', '국제 성소수자 혐오 반대의 날 (IDAHOBIT)', date '2027-05-17',
   '성적 지향, 성별 정체성, 성별 표현, 성 특성을 이유로 한 차별에 함께 맞서는 날이에요.',
   jsonb_build_object('label', '기념일 소개 (May 17)', 'url', 'https://may17.org/')),
  ('nonbinary-day-2027', '국제 논바이너리의 날', date '2027-07-14',
   '여성과 남성이라는 두 범주만으로 자신을 설명하지 않는 논바이너리의 다양한 삶을 기리는 날이에요.',
   null),
  ('bi-visibility-2027', '양성애 가시성의 날', date '2027-09-23',
   '양성애자의 다양한 삶을 축하하고, 양성애에 대한 편견을 돌아보는 날이에요.',
   jsonb_build_object('label', '기념일 소개 (Bi Visibility Day)', 'url', 'https://bivisibilityday.com/')),
  ('intersex-awareness-2027', '인터섹스 인식의 날', date '2027-10-26',
   '다양한 성 특성을 지닌 인터섹스의 삶을 알아가고, 자기 몸에 대해 스스로 결정할 권리를 함께 이야기하는 날이에요.',
   jsonb_build_object('label', '기념일 소개 (Intersex Day)', 'url', 'https://intersexday.org/en/')),
  ('tdor-2027', '트랜스젠더 추모의 날 (TDoR)', date '2027-11-20',
   '혐오와 폭력으로 세상을 떠난 트랜스젠더를 기억하고, 누구나 안전하게 살아갈 수 있기를 함께 바라는 날이에요.',
   jsonb_build_object('label', '추모의 날 소개 (Trans Remembrance Project)', 'url', 'https://www.transremembrance.org/')),
  ('world-aids-day-2027', '세계 에이즈의 날', date '2027-12-01',
   'HIV와 함께 살아가는 사람들과 연대하고, 에이즈로 세상을 떠난 분들을 기억하며 낙인과 차별에 맞서는 날이에요.',
   jsonb_build_object('label', '기념일 소개 (UNAIDS)', 'url', 'https://www.unaids.org/en/World_AIDS_Day'))
) as observances(id, title, date, description, link)
on conflict (id) do nothing;
