alter table public.stars
  drop constraint stars_photo_path_check,
  add constraint stars_photo_path_check check (
    photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpeg)$'
  ),
  add column photo_description text check (
    photo_description is null
    or (photo_path is not null and char_length(photo_description) between 1 and 200)
  );

grant insert (photo_description) on public.stars to authenticated;

-- The DB-only contract stack does not run Storage.
do $$
begin
  if pg_catalog.to_regclass('storage.buckets') is not null then
    update storage.buckets
      set allowed_mime_types = array['image/webp', 'image/jpeg']
      where id = 'star-photos';
  end if;
end
$$;
