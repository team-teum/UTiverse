-- Link the existing international observances to examples of Korean advocacy.
update public.events as event
set title = source.title, link = jsonb_build_object('label', source.label, 'url', source.url)
from (values
  ('tdov-2027',
   '국제 트랜스젠더 가시화의 날 (TDoV)',
   '무지개행동의 가시화 공동행동',
   'https://rainbowaction.kr/acts/?bmode=view&idx=169853744'),
  ('lesbian-visibility-2027',
   '레즈비언 가시화의 날',
   '행성인의 기념 성명',
   'https://lgbtpride.or.kr/xe/anoucement/1936783'),
  ('idahobit-2027',
   '국제 성소수자 혐오 반대의 날 (IDAHOBIT)',
   '국내 공동행동 소식 (무지개행동)',
   'https://rainbowaction.kr/news/?bmode=view&idx=169853389'),
  ('nonbinary-day-2027',
   '국제 논바이너리의 날',
   '제주퀴어프라이드의 기념 논평',
   'https://www.jejuqueerpride.org/?bmode=view&idx=166790131&t=board'),
  ('bi-visibility-2027',
   '바이섹슈얼 가시화의 날',
   '띵동의 가시화 캠페인',
   'https://ddingdong.kr/notice/?bmode=view&idx=156487002'),
  ('intersex-awareness-2027',
   '인터섹스 가시화의 날',
   '무지개행동의 기념 메시지',
   'https://rainbowaction.kr/statements/?bmode=view&idx=169856247'),
  ('tdor-2027',
   '트랜스젠더 추모의 날 (TDoR)',
   '국내 추모 활동 (무지개행동)',
   'https://rainbowaction.kr/acts/?bmode=view&idx=174940813'),
  ('world-aids-day-2027',
   '세계 에이즈의 날',
   '행성인의 HIV 인권 성명',
   'https://lgbtpride.or.kr/xe/anoucement/1937097')
) as source(id, title, label, url)
where event.id = source.id;

-- These dates are remembrance anniversaries, not announced gatherings.
insert into public.events (id, title, date, place, host, description, tags, link, is_example)
select id, title, date, '대한민국', '국내 추모일', description,
       array['기념일', '추모'], jsonb_build_object('label', label, 'url', url), false
from (values
  ('byun-heesoo-remembrance-2027', '변희수 하사를 기억하는 날', date '2027-02-27',
   '트랜스젠더 군인 변희수 하사의 삶과 용기를 기억해요. 추모일을 표시한 것으로, 올해 추모 행사 일정은 아니에요.',
   '변희수 하사 추모 기록 (군인권센터)', 'https://mhrk.org/press/?bmode=view&idx=169136508'),
  ('yookwoodang-remembrance-2027', '육우당을 기억하는 날', date '2027-04-26',
   '청소년 성소수자 인권활동가이자 시를 쓴 육우당을 기억해요. 추모일을 표시한 것으로, 올해 추모 행사 일정은 아니에요.',
   '육우당 추모 기록 (행성인)', 'https://www.lgbtpride.or.kr/xe/notice/62131')
) as memorial(id, title, date, description, label, url)
on conflict (id) do nothing;
