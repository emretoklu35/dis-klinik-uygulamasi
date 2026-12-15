-- =============================================================================
-- Profil fotoğrafı
--   * Herkes yalnızca kendi fotoğrafını ekler / değiştirir / kaldırır.
--   * Üye yönetimi yetkisi olan (uye.yonet) bir başkasının fotoğrafını yalnızca kaldırabilir.
--   * Fotoğrafı aynı kliniğin üyeleri görür (özel depo, geçici adresle).
--   * Dosya yolu: <klinik>/<üye>/<rastgele>.jpg
-- =============================================================================

alter table public.clinic_members add column photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profil', 'profil', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- Kişinin bu klinikteki üyelik kimliği
create function private.my_member_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.clinic_members where user_id = auth.uid() and status = 'aktif'
$$;
grant execute on function private.my_member_ids() to authenticated;

create function private.my_clinic_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select clinic_id from public.clinic_members where user_id = auth.uid() and status = 'aktif'
$$;
grant execute on function private.my_clinic_ids() to authenticated;

create policy "profil foto okuma" on storage.objects for select to authenticated
  using (bucket_id = 'profil'
         and (storage.foldername(name))[1] in (select c::text from private.my_clinic_ids() c));

create policy "profil foto yukleme" on storage.objects for insert to authenticated
  with check (bucket_id = 'profil'
              and (storage.foldername(name))[1] in (select c::text from private.my_clinic_ids() c)
              and (storage.foldername(name))[2] in (select m::text from private.my_member_ids() m));

create policy "profil foto silme" on storage.objects for delete to authenticated
  using (bucket_id = 'profil'
         and (storage.foldername(name))[2] in (select m::text from private.my_member_ids() m));

-- Fotoğrafı ayarla (p_path null: kaldır). Eski dosyanın silinmesi uygulamadan yapılır.
create function public.set_member_photo(p_member uuid, p_path text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
  v_user   uuid;
  v_old    text;
begin
  select clinic_id, user_id, photo_path into v_clinic, v_user, v_old
    from public.clinic_members where id = p_member;
  if v_clinic is null then
    raise exception 'Kişi bulunamadı.' using errcode = 'P0002';
  end if;
  if v_user is distinct from auth.uid() then
    -- Başkasının fotoğrafı: yalnızca üye yönetimi yetkisiyle ve yalnızca kaldırma
    if p_path is not null or not private.has_permission(v_clinic, 'uye.yonet') then
      raise exception 'Yalnızca kendi fotoğrafınızı değiştirebilirsiniz.' using errcode = '42501';
    end if;
  elsif p_path is not null then
    if left(p_path, length(v_clinic || '/' || p_member || '/')) <> v_clinic || '/' || p_member || '/'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'profil' and o.name = p_path) then
      raise exception 'Fotoğraf dosyası bulunamadı.' using errcode = '23514';
    end if;
  end if;
  update public.clinic_members set photo_path = p_path where id = p_member;
  return v_old;
end;
$$;

revoke execute on function public.set_member_photo(uuid, text) from public, anon;
grant execute on function public.set_member_photo(uuid, text) to authenticated;
revoke execute on all functions in schema private from public, anon;
