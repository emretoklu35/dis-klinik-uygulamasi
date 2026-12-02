-- =============================================================================
-- Ekip: çalışan profili (ünvan, telefonlar, işe başlama, doğum günü), ekip rehberi
-- ve doğum günü kutlaması.
--  - Profilin tamamını yalnızca kişinin kendisi ve yönetim (uye.yonet) görür.
--  - Diğer çalışanlar team_directory() ile yalnızca paylaşılabilir alanları görür:
--    ad, roller, ünvan, iş telefonu; cep telefonu ve doğum günü YALNIZCA kişi
--    paylaşmayı seçtiyse (varsayılan kapalı). Doğum yılı hiç tutulmaz.
--  - Paylaşım tercihlerini yalnızca kişinin kendisi değiştirir (açık rıza).
-- =============================================================================

create table public.member_profiles (
  member_id          uuid primary key,
  clinic_id          uuid not null references public.clinics (id),
  title              text check (char_length(title) <= 80),
  work_phone         text check (char_length(work_phone) <= 40),
  mobile_phone       text check (char_length(mobile_phone) <= 30),
  mobile_shared      boolean not null default false,
  emergency_contact  text check (char_length(emergency_contact) <= 120),
  started_on         date,
  birthday_day       smallint check (birthday_day between 1 and 31),
  birthday_month     smallint check (birthday_month between 1 and 12),
  birthday_shared    boolean not null default false,
  updated_at         timestamptz not null default now(),
  foreign key (clinic_id, member_id) references public.clinic_members (clinic_id, id),
  check ((birthday_day is null) = (birthday_month is null)),
  check (birthday_day is null
         or birthday_day <= case when birthday_month = 2 then 29
                                 when birthday_month in (4, 6, 9, 11) then 30 else 31 end)
);

alter table public.member_profiles enable row level security;

create policy member_profiles_select on public.member_profiles for select to authenticated
  using (
    member_id = private.current_member(clinic_id)
    or private.has_permission(clinic_id, 'uye.yonet')
  );
grant select on public.member_profiles to authenticated;

-- Ekip rehberi: klinikteki herkes (ekran tableti hariç) paylaşılabilir alanlarla.
create function public.team_directory(p_clinic uuid)
returns table (
  member_id uuid, display_name text, status public.member_status, roles text[],
  title text, work_phone text, mobile_phone text,
  birthday_day smallint, birthday_month smallint, is_me boolean
)
language sql stable security definer set search_path = ''
as $$
  with me as (select private.current_member(p_clinic) as id,
                     private.has_permission(p_clinic, 'uye.yonet') as admin)
  select m.id, m.display_name, m.status,
         array_agg(r.role::text order by r.role),
         p.title, p.work_phone,
         case when p.mobile_shared or m.id = me.id or me.admin then p.mobile_phone end,
         case when p.birthday_shared or m.id = me.id then p.birthday_day end,
         case when p.birthday_shared or m.id = me.id then p.birthday_month end,
         m.id = me.id
    from public.clinic_members m
    cross join me
    join public.member_roles r on r.member_id = m.id
    left join public.member_profiles p on p.member_id = m.id
   where m.clinic_id = p_clinic
     and me.id is not null
     -- Pasif üyeleri yalnızca yönetim görür
     and (m.status = 'aktif' or me.admin)
   group by m.id, m.display_name, m.status, p.title, p.work_phone, p.mobile_phone,
            p.mobile_shared, p.birthday_day, p.birthday_month, p.birthday_shared, me.id, me.admin
  having not ('ekran' = any (array_agg(r.role::text)));
$$;

-- Kişi kendi profilini kaydeder: telefonlar, acil durum kişisi, doğum günü ve paylaşım tercihleri.
create function public.save_my_profile(
  p_clinic uuid, p_work_phone text, p_mobile text, p_mobile_shared boolean,
  p_emergency text, p_bday_day smallint, p_bday_month smallint, p_bday_shared boolean
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_member(p_clinic);
begin
  if v_me is null then
    raise exception 'Bu klinikte üyeliğiniz yok.' using errcode = '42501';
  end if;
  if p_bday_shared and (p_bday_day is null or p_bday_month is null) then
    raise exception 'Doğum gününüzü paylaşmak için gün ve ayı seçin.' using errcode = '22023';
  end if;
  insert into public.member_profiles (member_id, clinic_id, work_phone, mobile_phone, mobile_shared,
                                      emergency_contact, birthday_day, birthday_month,
                                      birthday_shared, updated_at)
  values (v_me, p_clinic, nullif(btrim(p_work_phone), ''), nullif(btrim(p_mobile), ''),
          coalesce(p_mobile_shared, false) and nullif(btrim(p_mobile), '') is not null,
          nullif(btrim(p_emergency), ''), p_bday_day, p_bday_month,
          coalesce(p_bday_shared, false), now())
  on conflict (member_id) do update
    set work_phone = excluded.work_phone, mobile_phone = excluded.mobile_phone,
        mobile_shared = excluded.mobile_shared, emergency_contact = excluded.emergency_contact,
        birthday_day = excluded.birthday_day, birthday_month = excluded.birthday_month,
        birthday_shared = excluded.birthday_shared, updated_at = now();
end;
$$;

-- Yönetim bir çalışanın iş bilgilerini kaydeder (ünvan, iş/cep telefonu, acil durum, işe başlama).
-- Paylaşım tercihlerine ve doğum gününe dokunmaz: onlar kişinin kendi kararı.
create function public.save_member_profile(
  p_clinic uuid, p_member uuid, p_title text, p_work_phone text, p_mobile text,
  p_emergency text, p_started_on date
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_permission(p_clinic, 'uye.yonet') then
    raise exception 'Çalışan bilgilerini yalnızca sahip ve yönetici değiştirir.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clinic_members where id = p_member and clinic_id = p_clinic) then
    raise exception 'Çalışan bulunamadı.' using errcode = '22023';
  end if;
  insert into public.member_profiles (member_id, clinic_id, title, work_phone, mobile_phone,
                                      emergency_contact, started_on, updated_at)
  values (p_member, p_clinic, nullif(btrim(p_title), ''), nullif(btrim(p_work_phone), ''),
          nullif(btrim(p_mobile), ''), nullif(btrim(p_emergency), ''), p_started_on, now())
  on conflict (member_id) do update
    set title = excluded.title, work_phone = excluded.work_phone,
        mobile_phone = excluded.mobile_phone,
        -- Numara silinirse paylaşım da kapanır
        mobile_shared = member_profiles.mobile_shared and excluded.mobile_phone is not null,
        emergency_contact = excluded.emergency_contact, started_on = excluded.started_on,
        updated_at = now();
end;
$$;

-- -----------------------------------------------------------------------------
-- Doğum günü kutlaması: yalnızca uygulama içinde görünür (mesaj/SMS gitmez).
-- -----------------------------------------------------------------------------
create table public.birthday_wishes (
  clinic_id   uuid not null references public.clinics (id),
  member_id   uuid not null,
  from_member uuid not null,
  year        smallint not null,
  created_at  timestamptz not null default now(),
  primary key (member_id, from_member, year),
  foreign key (clinic_id, member_id) references public.clinic_members (clinic_id, id),
  foreign key (clinic_id, from_member) references public.clinic_members (clinic_id, id),
  check (member_id <> from_member)
);
alter table public.birthday_wishes enable row level security;

-- Kutlanan kişi kendisine gelenleri, kutlayan kendi kutlamalarını görür.
create policy birthday_wishes_select on public.birthday_wishes for select to authenticated
  using (
    member_id = private.current_member(clinic_id)
    or from_member = private.current_member(clinic_id)
  );
grant select on public.birthday_wishes to authenticated;

create function public.wish_birthday(p_clinic uuid, p_member uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me    uuid := private.current_member(p_clinic);
  v_today date := (now() at time zone (select timezone from public.clinics where id = p_clinic))::date;
begin
  if v_me is null then
    raise exception 'Bu klinikte üyeliğiniz yok.' using errcode = '42501';
  end if;
  if v_me = p_member then
    raise exception 'Kendinizi kutlayamazsınız.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.member_profiles p
      join public.clinic_members m on m.id = p.member_id and m.status = 'aktif'
     where p.member_id = p_member and p.clinic_id = p_clinic and p.birthday_shared
       and p.birthday_day = extract(day from v_today)
       and p.birthday_month = extract(month from v_today)
  ) then
    raise exception 'Bugün bu kişinin paylaşılan bir doğum günü yok.' using errcode = '22023';
  end if;
  insert into public.birthday_wishes (clinic_id, member_id, from_member, year)
  values (p_clinic, p_member, v_me, extract(year from v_today)::smallint)
  on conflict do nothing;
end;
$$;

revoke execute on function public.team_directory(uuid) from public, anon;
revoke execute on function public.save_my_profile(uuid, text, text, boolean, text, smallint, smallint, boolean) from public, anon;
revoke execute on function public.save_member_profile(uuid, uuid, text, text, text, text, date) from public, anon;
revoke execute on function public.wish_birthday(uuid, uuid) from public, anon;
grant execute on function public.team_directory(uuid) to authenticated;
grant execute on function public.save_my_profile(uuid, text, text, boolean, text, smallint, smallint, boolean) to authenticated;
grant execute on function public.save_member_profile(uuid, uuid, text, text, text, text, date) to authenticated;
grant execute on function public.wish_birthday(uuid, uuid) to authenticated;
