alter table public.stars
  add column photo_width integer,
  add column photo_height integer,
  -- Both may be absent for photos from older clients and for text-only stars.
  add constraint star_photo_dimensions check (
    (photo_width is null and photo_height is null)
    or (
      photo_path is not null
      and photo_width is not null and photo_height is not null
      and photo_width between 1 and 1600 and photo_height between 1 and 1600
    )
  );

grant insert (photo_width, photo_height) on public.stars to authenticated;
