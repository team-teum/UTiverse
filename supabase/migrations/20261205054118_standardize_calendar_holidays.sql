-- These two anniversaries use the same calendar category as all other holidays.
update public.events
set tags = array['기념일'], host = '국내 기념일',
    description = case id
      when 'byun-heesoo-remembrance-2027' then '트랜스젠더 군인 변희수 하사의 삶과 용기를 기억해요.'
      when 'yookwoodang-remembrance-2027' then '청소년 성소수자 인권활동가이자 시를 쓴 육우당을 기억해요.'
    end
where id in ('byun-heesoo-remembrance-2027', 'yookwoodang-remembrance-2027');
