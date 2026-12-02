-- 2026-07-01 인천 행정체제 개편을 지역 허용 목록에 반영한다(web/src/lib/regions.ts와 같은 목록).
-- 중구 내륙+동구 → 제물포구, 중구 영종·용유 → 영종구, 서구 → 서해구·검단구.
insert into private.valid_regions(sido, sigungu)
values ('인천광역시', '검단구'), ('인천광역시', '서해구'),
       ('인천광역시', '영종구'), ('인천광역시', '제물포구')
on conflict do nothing;

-- 동구는 전부 제물포구가 되어 그대로 옮긴다.
update private.profile_locations
set sigungu = '제물포구'
where sido = '인천광역시' and sigungu = '동구';
delete from private.valid_regions where sido = '인천광역시' and sigungu = '동구';

-- 둘로 나뉜 서구·중구는 어느 쪽인지 알 수 없어 저장된 위치를 그대로 둔다.
-- 앱 선택지에서는 빠지므로 위치를 바꿀 때 새 이름으로 다시 고르게 된다.
