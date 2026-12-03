-- =============================================================================
-- Yıllık izin: tüm ekip izin ister, yönetim onaylar; hak ediş işe başlama
-- tarihinden ve yaştan hesaplanır (İş Kanunu md. 53).
--  - 1–5 yıl (5 dahil): 14 gün · 5–15 yıl: 20 gün · 15 yıl ve üzeri: 26 gün
--  - 18 yaş ve altı ile 50 yaş ve üstü: en az 20 gün
--  - İzin günü kliniğin çalışma günleriyle sayılır; Pazar ve resmi tatiller düşülmez,
--    arife yarım gün sayılır. Yarım gün izin 0,5 gündür.
--  - Kullanılmayan izin devreder; kullanım en eski yılın hakkından düşülür.
--  - Doğum tarihinin tamamını yalnızca kişi ve yönetim görür; ekip, kişi paylaştıysa
--    yalnızca gün ve ayı görür (team_directory). Yaş hiçbir yerde ekibe gösterilmez.
--  - İzin türü (ör. rapor) sağlık bilgisi olabilir: ekip arkadaşları yalnızca "izinli" görür.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Profil: doğum tarihi ve izin hesabı ayarları
-- -----------------------------------------------------------------------------
alter table public.member_profiles
  add column birth_date            date check (birth_date between '1900-01-01' and '2100-01-01'),
  add column leave_tracked         boolean not null default true,
  add column leave_opening_used    numeric(5, 1) not null default 0
    check (leave_opening_used between 0 and 999),
  add column leave_annual_override smallint check (leave_annual_override between 1 and 60);

-- Doğum günü (gün/ay) doğum tarihinden gelir; rehberde yalnızca bu ikisi paylaşılır.
create function private.member_profiles_sync_birthday()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.birth_date is not null then
    new.birthday_day := extract(day from new.birth_date);
    new.birthday_month := extract(month from new.birth_date);
  end if;
  return new;
end;
$$;
create trigger member_profiles_sync_birthday
  before insert or update of birth_date on public.member_profiles
  for each row execute function private.member_profiles_sync_birthday();

create function private.check_birth_date(p_clinic uuid, p_birth date)
returns void
language plpgsql stable set search_path = ''
as $$
declare
  v_today date := (now() at time zone (select timezone from public.clinics where id = p_clinic))::date;
begin
  if p_birth is not null
     and (p_birth > v_today - interval '14 years' or p_birth < v_today - interval '90 years') then
    raise exception 'Doğum tarihini kontrol edin.' using errcode = '22023';
  end if;
end;
$$;

drop function public.save_my_profile(uuid, text, text, boolean, text, smallint, smallint, boolean);
drop function public.save_member_profile(uuid, uuid, text, text, text, text, date);

-- Kişi kendi profilini kaydeder. Doğum gününü paylaşmak için doğum tarihi gerekir.
create function public.save_my_profile(
  p_clinic uuid, p_work_phone text, p_mobile text, p_mobile_shared boolean,
  p_emergency text, p_birth_date date, p_bday_shared boolean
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
  if p_bday_shared and p_birth_date is null then
    raise exception 'Doğum gününüzü paylaşmak için doğum tarihinizi girin.' using errcode = '22023';
  end if;
  perform private.check_birth_date(p_clinic, p_birth_date);
  insert into public.member_profiles (member_id, clinic_id, work_phone, mobile_phone, mobile_shared,
                                      emergency_contact, birth_date, birthday_day, birthday_month,
                                      birthday_shared, updated_at)
  values (v_me, p_clinic, nullif(btrim(p_work_phone), ''), nullif(btrim(p_mobile), ''),
          coalesce(p_mobile_shared, false) and nullif(btrim(p_mobile), '') is not null,
          nullif(btrim(p_emergency), ''), p_birth_date, null, null,
          coalesce(p_bday_shared, false), now())
  on conflict (member_id) do update
    set work_phone = excluded.work_phone, mobile_phone = excluded.mobile_phone,
        mobile_shared = excluded.mobile_shared, emergency_contact = excluded.emergency_contact,
        birth_date = excluded.birth_date,
        birthday_day = extract(day from excluded.birth_date),
        birthday_month = extract(month from excluded.birth_date),
        birthday_shared = excluded.birthday_shared, updated_at = now();
end;
$$;

-- Yönetim iş bilgilerini ve doğum tarihini kaydeder (paylaşım tercihlerine dokunmaz).
create function public.save_member_profile(
  p_clinic uuid, p_member uuid, p_title text, p_work_phone text, p_mobile text,
  p_emergency text, p_started_on date, p_birth_date date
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
  perform private.check_birth_date(p_clinic, p_birth_date);
  insert into public.member_profiles (member_id, clinic_id, title, work_phone, mobile_phone,
                                      emergency_contact, started_on, birth_date, updated_at)
  values (p_member, p_clinic, nullif(btrim(p_title), ''), nullif(btrim(p_work_phone), ''),
          nullif(btrim(p_mobile), ''), nullif(btrim(p_emergency), ''), p_started_on, p_birth_date, now())
  on conflict (member_id) do update
    set title = excluded.title, work_phone = excluded.work_phone,
        mobile_phone = excluded.mobile_phone,
        mobile_shared = member_profiles.mobile_shared and excluded.mobile_phone is not null,
        emergency_contact = excluded.emergency_contact, started_on = excluded.started_on,
        birth_date = excluded.birth_date,
        birthday_day = case when excluded.birth_date is null then member_profiles.birthday_day
                            else extract(day from excluded.birth_date) end,
        birthday_month = case when excluded.birth_date is null then member_profiles.birthday_month
                              else extract(month from excluded.birth_date) end,
        updated_at = now();
end;
$$;

-- Yönetim izin hesabını ayarlar: takip açık mı, sisteme geçmeden önce kullanılan gün,
-- klinik kanundan fazla veriyorsa yıllık gün.
create function public.set_leave_settings(
  p_clinic uuid, p_member uuid, p_tracked boolean, p_opening numeric, p_override smallint
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_permission(p_clinic, 'uye.yonet') then
    raise exception 'İzin ayarlarını yalnızca sahip ve yönetici değiştirir.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clinic_members where id = p_member and clinic_id = p_clinic) then
    raise exception 'Çalışan bulunamadı.' using errcode = '22023';
  end if;
  if p_opening is null or p_opening < 0 or p_opening > 999 or p_opening * 2 <> round(p_opening * 2) then
    raise exception 'Açılış kullanımı 0 ya da yarım gün katları olmalı.' using errcode = '22023';
  end if;
  insert into public.member_profiles (member_id, clinic_id, leave_tracked, leave_opening_used,
                                      leave_annual_override, updated_at)
  values (p_member, p_clinic, coalesce(p_tracked, true), p_opening, p_override, now())
  on conflict (member_id) do update
    set leave_tracked = excluded.leave_tracked, leave_opening_used = excluded.leave_opening_used,
        leave_annual_override = excluded.leave_annual_override, updated_at = now();
end;
$$;

-- -----------------------------------------------------------------------------
-- 2) Resmi tatiller (izin günü sayımında düşülür; arife yarım gün)
-- -----------------------------------------------------------------------------
create table public.public_holidays (
  day  date primary key,
  name text not null,
  half boolean not null default false
);
alter table public.public_holidays enable row level security;
create policy public_holidays_select on public.public_holidays for select to authenticated using (true);
grant select on public.public_holidays to authenticated;

-- Dini bayramlar Diyanet takvimine göredir; her yıl yeni yıl eklenir.
insert into public.public_holidays (day, name, half) values
  ('2026-01-01', 'Yılbaşı', false),
  ('2026-03-19', 'Ramazan Bayramı arifesi', true),
  ('2026-03-20', 'Ramazan Bayramı', false),
  ('2026-03-21', 'Ramazan Bayramı', false),
  ('2026-03-22', 'Ramazan Bayramı', false),
  ('2026-04-23', 'Ulusal Egemenlik ve Çocuk Bayramı', false),
  ('2026-05-01', 'Emek ve Dayanışma Günü', false),
  ('2026-05-19', 'Atatürk''ü Anma, Gençlik ve Spor Bayramı', false),
  ('2026-05-26', 'Kurban Bayramı arifesi', true),
  ('2026-05-27', 'Kurban Bayramı', false),
  ('2026-05-28', 'Kurban Bayramı', false),
  ('2026-05-29', 'Kurban Bayramı', false),
  ('2026-05-30', 'Kurban Bayramı', false),
  ('2026-07-15', 'Demokrasi ve Milli Birlik Günü', false),
  ('2026-08-30', 'Zafer Bayramı', false),
  ('2026-10-28', 'Cumhuriyet Bayramı arifesi', true),
  ('2026-10-29', 'Cumhuriyet Bayramı', false),
  ('2027-01-01', 'Yılbaşı', false),
  ('2027-03-08', 'Ramazan Bayramı arifesi', true),
  ('2027-03-09', 'Ramazan Bayramı', false),
  ('2027-03-10', 'Ramazan Bayramı', false),
  ('2027-03-11', 'Ramazan Bayramı', false),
  ('2027-04-23', 'Ulusal Egemenlik ve Çocuk Bayramı', false),
  ('2027-05-01', 'Emek ve Dayanışma Günü', false),
  ('2027-05-15', 'Kurban Bayramı arifesi', true),
  ('2027-05-16', 'Kurban Bayramı', false),
  ('2027-05-17', 'Kurban Bayramı', false),
  ('2027-05-18', 'Kurban Bayramı', false),
  ('2027-05-19', 'Kurban Bayramı · Atatürk''ü Anma, Gençlik ve Spor Bayramı', false),
  ('2027-07-15', 'Demokrasi ve Milli Birlik Günü', false),
  ('2027-08-30', 'Zafer Bayramı', false),
  ('2027-10-28', 'Cumhuriyet Bayramı arifesi', true),
  ('2027-10-29', 'Cumhuriyet Bayramı', false);

-- Bir aralıkta izinden düşülecek gün: kliniğin çalışma günleri, resmi tatil hariç,
-- arife ve yarım gün izin 0,5.
create function private.leave_day_count(p_clinic uuid, p_first date, p_last date, p_half boolean)
returns numeric
language sql stable set search_path = ''
as $$
  select coalesce(sum(
           case when not (extract(isodow from d)::smallint = any (c.working_days)) then 0
                when h.day is not null and not h.half then 0
                when h.half or p_half then 0.5
                else 1 end), 0)::numeric
    from generate_series(p_first, case when p_half then p_first else p_last end, interval '1 day') as g(d)
    cross join (select working_days from public.clinics where id = p_clinic) c
    left join public.public_holidays h on h.day = g.d::date;
$$;

-- Talep formundaki "bakiyeden düşecek" önizlemesi
create function public.leave_day_count(p_clinic uuid, p_first date, p_last date, p_half boolean)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select case when private.current_member(p_clinic) is null then null
              else private.leave_day_count(p_clinic, p_first, p_last, coalesce(p_half, false)) end;
$$;

-- -----------------------------------------------------------------------------
-- 3) İzinler: hekim izinleri tüm ekibe genişler
-- -----------------------------------------------------------------------------
alter table public.doctor_leaves rename to staff_leaves;
alter index public.doctor_leaves_clinic_day_idx rename to staff_leaves_clinic_day_idx;
alter index public.doctor_leaves_member_idx rename to staff_leaves_member_idx;

alter table public.staff_leaves drop constraint doctor_leaves_reason_check;
-- Eski türler: izin → yıllık izin, hastalık → rapor. Saatli eski "izin"ler "diğer" olur
-- (yıllık izin yalnızca tüm gün ya da yarım gün girilir).
update public.staff_leaves
   set reason = case when reason = 'izin' and starts is not null then 'diger'
                     when reason = 'izin' then 'yillik'
                     when reason = 'hastalik' then 'rapor'
                     else reason end;
alter table public.staff_leaves
  add constraint staff_leaves_reason_check
    check (reason in ('yillik', 'mazeret', 'rapor', 'ucretsiz', 'kongre', 'diger')),
  add column half text check (half in ('sabah', 'ogle')),
  add column day_count numeric(4, 1) not null default 0,
  add constraint staff_leaves_half_day_check
    check (half is null or (starts is not null and first_day = last_day)),
  add constraint staff_leaves_annual_check
    check (reason <> 'yillik' or starts is null or half is not null);

update public.staff_leaves
   set day_count = case when starts is null
                        then private.leave_day_count(clinic_id, first_day, last_day, false)
                        else 0 end;

drop policy doctor_leaves_select on public.staff_leaves;
-- Kayıtların tamamını (tür, not) yalnızca kişinin kendisi ve yönetim görür.
-- Ekip ve takvim onaylı izinleri team_leaves() ile türü gizlenmiş olarak görür.
create policy staff_leaves_select on public.staff_leaves for select to authenticated
  using (
    member_id = private.current_member(clinic_id)
    or private.has_permission(clinic_id, 'klinik.yonet')
    or private.has_permission(clinic_id, 'uye.yonet')
  );

drop function public.request_doctor_leave(uuid, uuid, date, date, time, time, text, text);
drop function public.decide_doctor_leave(uuid, boolean, text);
drop function public.delete_doctor_leave(uuid);

-- Takvim ve ekip için izinler. Yönetim tümünü (bekleyenler dahil, gerçek türüyle) görür;
-- diğerleri yalnızca onaylı izinleri, türü "izin" olarak görür (kendi izinleri hariç).
create function public.team_leaves(p_clinic uuid, p_from date, p_to date)
returns table (
  id uuid, member_id uuid, first_day date, last_day date, starts time, ends time,
  half text, reason text, status public.leave_status, day_count numeric
)
language sql stable security definer set search_path = ''
as $$
  with me as (select private.current_member(p_clinic) as id,
                     private.has_permission(p_clinic, 'klinik.yonet')
                       or private.has_permission(p_clinic, 'uye.yonet') as admin)
  select l.id, l.member_id, l.first_day, l.last_day, l.starts, l.ends, l.half,
         case when me.admin or l.member_id = me.id then l.reason else 'izin' end,
         l.status,
         case when me.admin or l.member_id = me.id then l.day_count end
    from public.staff_leaves l
    cross join me
   where l.clinic_id = p_clinic and me.id is not null
     and l.first_day <= p_to and l.last_day >= p_from
     and (l.status = 'onaylandi' or ((me.admin or l.member_id = me.id) and l.status = 'bekliyor'))
   order by l.first_day, l.starts nulls first;
$$;

-- -----------------------------------------------------------------------------
-- 4) Hak ediş ve bakiye
-- -----------------------------------------------------------------------------
-- Kıdem yılı ve yaşa göre o yılın hakkı
create function private.annual_leave_days(p_year int, p_age int, p_override smallint)
returns table (days int, rule text)
language sql immutable set search_path = ''
as $$
  with base as (
    select case when p_year <= 5 then 14 when p_year < 15 then 20 else 26 end as d,
           case when p_year <= 5 then '1–5 yıl' when p_year < 15 then '5–15 yıl'
                else '15 yıl ve üzeri' end as r
  ), aged as (
    select case when p_age is not null and (p_age <= 18 or p_age >= 50) and d < 20 then 20 else d end as d,
           case when p_age is not null and p_age >= 50 and d < 20 then '50 yaş ve üstü · en az 20'
                when p_age is not null and p_age <= 18 and d < 20 then '18 yaş ve altı · en az 20'
                else r end as r
      from base
  )
  select case when p_override is not null and p_override > d then p_override else d end,
         case when p_override is not null and p_override > d then 'Klinik kararı' else r end
    from aged;
$$;

-- Bir çalışanın izin hesabı: yıllara göre hak, kullanılan (en eski yıldan), kalan
create function private.member_leave(p_member uuid)
returns table (
  tracked boolean, started_on date, birth_date date, age int, opening numeric,
  entitled numeric, used numeric, pending numeric, remaining numeric, unused_old numeric,
  years jsonb, next_on date, next_days int
)
language plpgsql stable set search_path = ''
as $$
declare
  v_clinic uuid;
  v_today  date;
  v_p      public.member_profiles;
  v_k      int := 1;
  v_d      date;
  v_age    int;
  v_days   int;
  v_rule   text;
  v_list   jsonb := '[]'::jsonb;
  v_rest   numeric;
  v_out    jsonb := '[]'::jsonb;
  v_y      jsonb;
  v_u      numeric;
  v_i      int := 0;
begin
  select m.clinic_id into v_clinic from public.clinic_members m where m.id = p_member;
  v_today := (now() at time zone (select timezone from public.clinics where id = v_clinic))::date;
  select * into v_p from public.member_profiles where member_id = p_member;

  tracked := coalesce(v_p.leave_tracked, true);
  started_on := v_p.started_on;
  birth_date := v_p.birth_date;
  age := case when v_p.birth_date is not null
              then extract(year from age(v_today, v_p.birth_date))::int end;
  opening := coalesce(v_p.leave_opening_used, 0);
  entitled := 0;

  if v_p.started_on is not null then
    loop
      v_d := (v_p.started_on + make_interval(years => v_k))::date;
      exit when v_d > v_today or v_k > 60;
      v_age := case when v_p.birth_date is not null
                    then extract(year from age(v_d, v_p.birth_date))::int end;
      select a.days, a.rule into v_days, v_rule
        from private.annual_leave_days(v_k, v_age, v_p.leave_annual_override) a;
      v_list := v_list || jsonb_build_object('start', v_d, 'year', v_k, 'days', v_days, 'rule', v_rule);
      entitled := entitled + v_days;
      v_k := v_k + 1;
    end loop;
    next_on := v_d;
    v_age := case when v_p.birth_date is not null
                  then extract(year from age(v_d, v_p.birth_date))::int end;
    select a.days into next_days from private.annual_leave_days(v_k, v_age, v_p.leave_annual_override) a;
  end if;

  select coalesce(sum(l.day_count) filter (where l.status = 'onaylandi'), 0),
         coalesce(sum(l.day_count) filter (where l.status = 'bekliyor'), 0)
    into used, pending
    from public.staff_leaves l
   where l.member_id = p_member and l.reason = 'yillik';

  remaining := entitled - opening - used;

  -- Kullanım en eski yılın hakkından düşülür
  v_rest := opening + used;
  unused_old := 0;
  for v_y in select value from jsonb_array_elements(v_list) loop
    v_i := v_i + 1;
    v_u := least((v_y ->> 'days')::numeric, greatest(v_rest, 0));
    v_rest := v_rest - v_u;
    v_out := v_out || (v_y || jsonb_build_object('used', v_u, 'left', (v_y ->> 'days')::numeric - v_u));
    if v_i < jsonb_array_length(v_list) then
      unused_old := unused_old + (v_y ->> 'days')::numeric - v_u;
    end if;
  end loop;
  years := v_out;
  return next;
end;
$$;

-- Bakiyeler: yönetim tüm ekibi (tablet hariç), diğerleri yalnızca kendisini görür.
create function public.leave_balances(p_clinic uuid)
returns table (
  member_id uuid, display_name text, status public.member_status, tracked boolean,
  started_on date, birth_date date, age int, opening numeric, annual_override smallint,
  entitled numeric, used numeric, pending numeric, remaining numeric, unused_old numeric,
  years jsonb, next_on date, next_days int
)
language sql stable security definer set search_path = ''
as $$
  with me as (select private.current_member(p_clinic) as id,
                     private.has_permission(p_clinic, 'uye.yonet') as admin)
  select m.id, m.display_name, m.status, b.tracked, b.started_on, b.birth_date, b.age, b.opening,
         p.leave_annual_override, b.entitled, b.used, b.pending, b.remaining, b.unused_old,
         b.years, b.next_on, b.next_days
    from public.clinic_members m
    cross join me
    left join public.member_profiles p on p.member_id = m.id
    cross join lateral private.member_leave(m.id) b
   where m.clinic_id = p_clinic and me.id is not null
     and (me.admin or m.id = me.id)
     and exists (select 1 from public.member_roles r where r.member_id = m.id and r.role <> 'ekran')
   order by m.display_name;
$$;

-- -----------------------------------------------------------------------------
-- 5) İzin talebi, yanıt ve silme
-- -----------------------------------------------------------------------------
-- Çalışan kendisi için ister (onay bekler); yönetim herkes için doğrudan girer (onaylı).
-- Yarım gün: sabah = açılış–gün ortası, öğleden sonra = gün ortası–kapanış.
create function public.request_leave(
  p_clinic uuid, p_member uuid, p_first date, p_last date, p_half text,
  p_starts time, p_ends time, p_reason text, p_note text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me     uuid := private.current_member(p_clinic);
  v_admin  boolean := private.has_permission(p_clinic, 'klinik.yonet');
  v_c      public.clinics;
  v_mid    time;
  v_starts time := p_starts;
  v_ends   time := p_ends;
  v_last   date := p_last;
  v_count  numeric;
  v_bal    record;
  v_id     uuid;
begin
  if v_me is null then
    raise exception 'Bu klinikte yetkiniz yok.' using errcode = '42501';
  end if;
  if not v_admin and p_member <> v_me then
    raise exception 'Yalnızca kendiniz için izin isteyebilirsiniz.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.clinic_members m
     where m.id = p_member and m.clinic_id = p_clinic and m.status = 'aktif'
       and exists (select 1 from public.member_roles r where r.member_id = m.id and r.role <> 'ekran')
  ) then
    raise exception 'Çalışan bulunamadı.' using errcode = '22023';
  end if;
  if p_reason is null or p_reason not in ('yillik', 'mazeret', 'rapor', 'ucretsiz', 'kongre', 'diger') then
    raise exception 'İzin türünü seçin.' using errcode = '22023';
  end if;
  select * into v_c from public.clinics where id = p_clinic;

  if p_half is not null then
    if p_half not in ('sabah', 'ogle') then
      raise exception 'Yarım gün sabah ya da öğleden sonra olur.' using errcode = '22023';
    end if;
    v_last := p_first;
    v_mid := v_c.open_time + make_interval(
      mins => (floor(extract(epoch from (v_c.close_time - v_c.open_time)) / 60 / 2 / 30) * 30)::int);
    v_starts := case when p_half = 'sabah' then v_c.open_time else v_mid end;
    v_ends := case when p_half = 'sabah' then v_mid else v_c.close_time end;
  elsif p_reason = 'yillik' and p_starts is not null then
    raise exception 'Yıllık izin tüm gün ya da yarım gün olarak girilir.' using errcode = '22023';
  end if;

  if v_last < p_first then
    raise exception 'Bitiş günü başlangıçtan önce olamaz.' using errcode = '22023';
  end if;
  if v_last - p_first > 90 then
    raise exception 'Tek seferde en fazla 90 günlük izin girilebilir.' using errcode = '22023';
  end if;
  if (v_starts is null) <> (v_ends is null)
     or (v_starts is not null and (p_first <> v_last or v_ends <= v_starts)) then
    raise exception 'Saatli izin tek gün için ve başlangıç bitişten önce olacak şekilde girilir.'
      using errcode = '22023';
  end if;
  if v_last < (now() at time zone v_c.timezone)::date then
    raise exception 'Geçmiş bir tarih için izin girilemez.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.staff_leaves l
     where l.member_id = p_member and l.status <> 'reddedildi'
       and l.first_day <= v_last and l.last_day >= p_first
       and (l.starts is null or v_starts is null or (l.starts < v_ends and l.ends > v_starts))
  ) then
    raise exception 'Bu tarihlerde zaten bir izin ya da bekleyen talep var.' using errcode = '22023';
  end if;

  v_count := case when p_half is not null then private.leave_day_count(p_clinic, p_first, p_first, true)
                  when v_starts is not null then 0
                  else private.leave_day_count(p_clinic, p_first, v_last, false) end;

  if p_reason = 'yillik' then
    if v_count = 0 then
      raise exception 'Seçilen günler çalışma günü değil (Pazar ya da resmi tatil).' using errcode = '22023';
    end if;
    select * into v_bal from private.member_leave(p_member);
    if not v_admin and v_bal.tracked and v_bal.remaining - v_bal.pending < v_count then
      raise exception 'Kalan yıllık izniniz yetmiyor (kullanılabilir % gün).',
        replace(trim(to_char(v_bal.remaining - v_bal.pending, 'FM9990.0')), '.0', '')
        using errcode = '22023';
    end if;
  end if;

  insert into public.staff_leaves (clinic_id, member_id, first_day, last_day, starts, ends, half,
                                   reason, note, status, requested_by, decided_by, decided_at, day_count)
  values (p_clinic, p_member, p_first, v_last, v_starts, v_ends, p_half, p_reason,
          nullif(btrim(p_note), ''),
          case when v_admin then 'onaylandi'::public.leave_status else 'bekliyor' end,
          v_me,
          case when v_admin then v_me end,
          case when v_admin then now() end,
          v_count)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.decide_leave(p_leave uuid, p_approve boolean, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
  v_status public.leave_status;
begin
  select clinic_id, status into v_clinic, v_status from public.staff_leaves where id = p_leave;
  if v_clinic is null or not private.has_permission(v_clinic, 'klinik.yonet') then
    raise exception 'İzin taleplerini yalnızca sahip ve yönetici yanıtlar.' using errcode = '42501';
  end if;
  if v_status <> 'bekliyor' then
    raise exception 'Bu talep zaten yanıtlanmış.' using errcode = '22023';
  end if;
  update public.staff_leaves
     set status = case when p_approve then 'onaylandi'::public.leave_status else 'reddedildi' end,
         decision_note = nullif(btrim(p_note), ''),
         decided_by = private.current_member(v_clinic),
         decided_at = now()
   where id = p_leave;
end;
$$;

-- Yönetim her izni siler; çalışan yalnızca kendi bekleyen talebini geri çeker.
create function public.delete_leave(p_leave uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_l public.staff_leaves;
begin
  select * into v_l from public.staff_leaves where id = p_leave;
  if v_l.id is null then
    raise exception 'İzin bulunamadı.' using errcode = '22023';
  end if;
  if not private.has_permission(v_l.clinic_id, 'klinik.yonet')
     and not (v_l.status = 'bekliyor' and v_l.member_id = private.current_member(v_l.clinic_id)) then
    raise exception 'Bu izni silme yetkiniz yok.' using errcode = '42501';
  end if;
  delete from public.staff_leaves where id = p_leave;
end;
$$;

-- Randevu kontrolü yeni tablo adıyla
create or replace function private.appointments_check_leave()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_tz    text;
  v_s     timestamp;
  v_e     timestamp;
begin
  if new.status in ('iptal', 'gelmedi') then return new; end if;
  if tg_op = 'UPDATE' and new.starts_at = old.starts_at and new.ends_at = old.ends_at
     and new.doctor_member_id = old.doctor_member_id then
    return new;
  end if;
  select timezone into v_tz from public.clinics where id = new.clinic_id;
  v_s := new.starts_at at time zone v_tz;
  v_e := new.ends_at at time zone v_tz;
  if exists (
    select 1 from public.staff_leaves l
     where l.member_id = new.doctor_member_id and l.status = 'onaylandi'
       and l.first_day <= v_e::date and l.last_day >= v_s::date
       and (l.starts is null
            or (v_s < l.first_day + l.ends and v_e > l.first_day + l.starts))
  ) then
    raise exception 'Hekim bu saatte izinli; başka bir saat ya da hekim seçin.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function public.save_my_profile(uuid, text, text, boolean, text, date, boolean) from public, anon;
revoke execute on function public.save_member_profile(uuid, uuid, text, text, text, text, date, date) from public, anon;
revoke execute on function public.set_leave_settings(uuid, uuid, boolean, numeric, smallint) from public, anon;
revoke execute on function public.leave_day_count(uuid, date, date, boolean) from public, anon;
revoke execute on function public.team_leaves(uuid, date, date) from public, anon;
revoke execute on function public.leave_balances(uuid) from public, anon;
revoke execute on function public.request_leave(uuid, uuid, date, date, text, time, time, text, text) from public, anon;
revoke execute on function public.decide_leave(uuid, boolean, text) from public, anon;
revoke execute on function public.delete_leave(uuid) from public, anon;
grant execute on function public.save_my_profile(uuid, text, text, boolean, text, date, boolean) to authenticated;
grant execute on function public.save_member_profile(uuid, uuid, text, text, text, text, date, date) to authenticated;
grant execute on function public.set_leave_settings(uuid, uuid, boolean, numeric, smallint) to authenticated;
grant execute on function public.leave_day_count(uuid, date, date, boolean) to authenticated;
grant execute on function public.team_leaves(uuid, date, date) to authenticated;
grant execute on function public.leave_balances(uuid) to authenticated;
grant execute on function public.request_leave(uuid, uuid, date, date, text, time, time, text, text) to authenticated;
grant execute on function public.decide_leave(uuid, boolean, text) to authenticated;
grant execute on function public.delete_leave(uuid) to authenticated;
