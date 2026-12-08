-- 별에 사진 한 장을 붙인다. 사진은 Storage 공개 버킷 star-photos의 `<profile_id>/<uuid>.webp`에 둔다.
-- 브라우저가 WebP로 다시 인코딩해 올리므로 위치 등 EXIF 메타데이터가 남지 않는다.

alter table public.stars
  add column photo_path text check (
    photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
  ),
  -- 다른 사람 폴더의 사진을 자기 별에 붙이지 못하게 한다.
  add constraint star_photo_owner check (
    photo_path is null or pg_catalog.split_part(photo_path, '/', 1) = profile_id::text
  );

grant insert (photo_path) on public.stars to authenticated;

-- 로컬 계약 테스트는 Storage 없이 DB만 띄운다. Storage가 있는 환경(운영·전체 로컬)에서만 버킷과 정책을 만든다.
do $$
begin
  if pg_catalog.to_regclass('storage.buckets') is null then
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('star-photos', 'star-photos', true, 2097152, array['image/webp'])
  on conflict (id) do update
    set public = excluded.public,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  -- 다른 사람의 사진은 공개 URL로 읽는다. API 조회는 자기 폴더만 연다(삭제에 필요).
  execute $policy$
    create policy star_photos_select_own on storage.objects for select to authenticated
      using (
        bucket_id = 'star-photos'
        and (storage.foldername(name))[1] = (select public.my_profile_id())::text
      )
  $policy$;
  execute $policy$
    create policy star_photos_insert_own on storage.objects for insert to authenticated
      with check (
        bucket_id = 'star-photos'
        and (storage.foldername(name))[1] = (select public.my_profile_id())::text
      )
  $policy$;
  execute $policy$
    create policy star_photos_delete_own on storage.objects for delete to authenticated
      using (
        bucket_id = 'star-photos'
        and (storage.foldername(name))[1] = (select public.my_profile_id())::text
      )
  $policy$;
end
$$;
