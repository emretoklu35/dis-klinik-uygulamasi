-- =============================================================================
-- Platform yönetimi (yönetici paneli): uygulamayı satan taraf klinikleri açar, listeler,
-- gerekirse durdurur.
--
--   * Platform yöneticisi hiçbir kliniğin üyesi değildir; hasta verisini görmez. Panelde
--     yalnızca klinik adı, sahibi ve sayılar (üye, hasta, son 30 gün randevu) görünür.
--   * Yeni klinik sunucu fonksiyonu (admin-create-clinic) ile açılır: sahip hesabı orada
--     oluşturulur, platform_create_clinic yalnızca sunucu anahtarıyla çağrılabilir.
--   * Durdurulan klinikte kimse hiçbir yetkiyi kullanamaz (clinics_with / current_member
--     durdurulan kliniği dışarıda bırakır); veriler silinmez, yeniden açılınca geri gelir.
-- =============================================================================

create table private.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.clinics
  add column suspended_at   timestamptz,
  add column suspended_note text check (suspended_note is null or length(suspended_note) <= 300);

create function public.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.platform_admins where user_id = (select auth.uid()))
$$;

-- Durdurulan klinik: yetki ve üyelik denetimleri onu görmez
create or replace function private.clinics_with(perm text)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select distinct m.clinic_id
  from public.clinic_members m
  join public.clinics c on c.id = m.clinic_id and c.suspended_at is null
  join public.member_roles r on r.member_id = m.id
  join public.role_permissions p on p.role = r.role
  where m.user_id = (select auth.uid())
    and m.status = 'aktif'
    and p.permission = perm
$$;

create or replace function private.current_member(p_clinic uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select m.id from public.clinic_members m
  join public.clinics c on c.id = m.clinic_id and c.suspended_at is null
  where m.clinic_id = p_clinic and m.user_id = (select auth.uid()) and m.status = 'aktif'
$$;

-- Kliniği olmayan hesap için: platform yöneticisi mi, kliniği durdurulmuş mu?
create function public.account_status()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'platform_admin', exists (select 1 from private.platform_admins where user_id = (select auth.uid())),
    'suspended', coalesce((
      select jsonb_agg(c.name order by c.name)
        from public.clinic_members m
        join public.clinics c on c.id = m.clinic_id
       where m.user_id = (select auth.uid()) and m.status = 'aktif' and c.suspended_at is not null
    ), '[]'::jsonb)
  )
$$;

-- Panel listesi: hasta verisi yok, yalnızca sayılar
create function public.platform_clinics()
returns table (
  id uuid, name text, created_at timestamptz, suspended_at timestamptz, suspended_note text,
  owner_name text, owner_email text, members integer, patients integer,
  appointments_30d integer, last_activity timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from private.platform_admins where user_id = (select auth.uid())) then
    raise exception 'Bu işlem yalnızca platform yöneticisi içindir.' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, c.created_at, c.suspended_at, c.suspended_note,
         o.display_name, o.email::text,
         (select count(*)::integer from public.clinic_members m
           where m.clinic_id = c.id and m.status = 'aktif'),
         (select count(*)::integer from public.patients p where p.clinic_id = c.id),
         (select count(*)::integer from public.appointments a
           where a.clinic_id = c.id and a.starts_at >= now() - interval '30 days'
             and a.starts_at < now()),
         (select max(l.at) from public.audit_log l where l.clinic_id = c.id)
    from public.clinics c
    left join lateral (
      select m.display_name, u.email
        from public.clinic_members m
        join public.member_roles r on r.member_id = m.id and r.role = 'sahip'
        join auth.users u on u.id = m.user_id
       where m.clinic_id = c.id and m.status = 'aktif'
       order by m.created_at
       limit 1
    ) o on true
   order by c.created_at desc;
end;
$$;

-- Yeni klinik + sahibi + koltuklar. Yalnızca sunucu fonksiyonu (service role) çağırır.
create function public.platform_create_clinic(
  p_name text, p_owner_user uuid, p_owner_name text, p_owner_is_doctor boolean, p_chairs integer
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
  v_member uuid;
begin
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Klinik adını yazın.' using errcode = '23514';
  end if;
  if length(trim(coalesce(p_owner_name, ''))) < 2 then
    raise exception 'Sahibin adını yazın.' using errcode = '23514';
  end if;
  if p_chairs is null or p_chairs not between 1 and 20 then
    raise exception 'Koltuk sayısı 1 ile 20 arasında olmalı.' using errcode = '23514';
  end if;
  if exists (select 1 from public.clinic_members where user_id = p_owner_user and status = 'aktif') then
    raise exception 'Bu e-posta zaten bir kliniğe bağlı.' using errcode = '23505';
  end if;
  if exists (select 1 from public.clinics where lower(name) = lower(trim(p_name))) then
    raise exception 'Bu adla bir klinik zaten var.' using errcode = '23505';
  end if;

  insert into public.clinics (name) values (trim(p_name)) returning id into v_clinic;
  insert into public.clinic_members (clinic_id, user_id, display_name)
  values (v_clinic, p_owner_user, trim(p_owner_name))
  returning id into v_member;
  insert into public.member_roles (member_id, clinic_id, role, granted_by)
  values (v_member, v_clinic, 'sahip', null);
  if p_owner_is_doctor then
    insert into public.member_roles (member_id, clinic_id, role, granted_by)
    values (v_member, v_clinic, 'hekim', null);
  end if;
  insert into public.chairs (clinic_id, name)
  select v_clinic, 'Koltuk ' || n from generate_series(1, p_chairs) n;
  return v_clinic;
end;
$$;

-- Durdur / yeniden aç
create function public.platform_set_clinic_suspended(p_clinic uuid, p_suspend boolean, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from private.platform_admins where user_id = (select auth.uid())) then
    raise exception 'Bu işlem yalnızca platform yöneticisi içindir.' using errcode = '42501';
  end if;
  if p_suspend and length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Durdurma gerekçesi yazın.' using errcode = '23514';
  end if;
  update public.clinics
     set suspended_at = case when p_suspend then now() end,
         suspended_note = case when p_suspend then trim(p_note) end
   where id = p_clinic;
  if not found then
    raise exception 'Klinik bulunamadı.' using errcode = 'P0002';
  end if;
end;
$$;

-- Sunucu fonksiyonu: e-postası verilen hesabın kimliği (varsa)
create function public.platform_user_id_by_email(p_email text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1
$$;

revoke execute on function public.is_platform_admin(), public.account_status(), public.platform_clinics(),
  public.platform_set_clinic_suspended(uuid, boolean, text),
  public.platform_create_clinic(text, uuid, text, boolean, integer),
  public.platform_user_id_by_email(text) from public, anon;
grant execute on function public.is_platform_admin(), public.account_status(), public.platform_clinics(),
  public.platform_set_clinic_suspended(uuid, boolean, text) to authenticated;
revoke execute on function public.platform_create_clinic(text, uuid, text, boolean, integer),
  public.platform_user_id_by_email(text) from authenticated;
grant execute on function public.platform_create_clinic(text, uuid, text, boolean, integer),
  public.platform_user_id_by_email(text) to service_role;
