-- =============================================================================
-- Paketler ve abonelik (Aşama 1)
--
--   * Ücret birimi aktif hekim. Personel (asistan, resepsiyon, muhasebe, yönetici) pakete
--     dahildir: hekim başına belli sayıda (makul kullanım). Sahip her pakette hazır gelir ve
--     personel sınırından düşmez; sahip aynı zamanda hekimse hekim hakkından biri onundur.
--     Pasif üyeler ve mesai ekranı (tablet) sayılmaz.
--   * Fiyatlar dinamik: yönetici panelinden değişir, her değişiklik geçmişe yazılır.
--     Klinik kendi anlaştığı fiyatı saklar; liste fiyatı değişince mevcut klinik etkilenmez.
--     "Yenilemede yeni fiyata geçir" en az 30 gün sonrası için planlanır.
--   * Durumlar: deneme → aktif → (ödeme gecikti, 7 gün her şey çalışır) → salt okunur.
--     Salt okunurda yalnızca okuma yetkileri çalışır (clinics_with içinde uygulanır).
--     Durdurma (clinics.suspended_at) önceki migration'daki gibi.
--   * Sınırlar sunucuda denetlenir: rol verme ve yeniden aktif etme sınırı aşamaz.
--   * Tutarlar TL, KDV hariç.
-- =============================================================================

create type public.subscription_status as enum ('deneme', 'aktif', 'salt_okunur', 'iptal');
create type public.billing_period as enum ('aylik', 'yillik');
create type public.upgrade_kind as enum ('hekim', 'personel', 'paket', 'diger');
create type public.upgrade_status as enum ('bekliyor', 'tamamlandi', 'reddedildi');

-- -----------------------------------------------------------------------------
-- Paketler (liste fiyatları). Herkes okuyabilir; yalnızca platform yöneticisi değiştirir.
-- -----------------------------------------------------------------------------
create table public.plans (
  code                 text primary key check (code ~ '^[a-z_]{2,30}$'),
  name                 text not null check (length(trim(name)) between 2 and 40),
  tagline              text check (tagline is null or length(tagline) <= 80),
  -- null: teklif ile (Kurumsal)
  monthly_price        numeric(12, 2) check (monthly_price >= 0),
  yearly_price         numeric(12, 2) check (yearly_price >= 0),
  extra_doctor_monthly numeric(12, 2) check (extra_doctor_monthly >= 0),
  extra_doctor_yearly  numeric(12, 2) check (extra_doctor_yearly >= 0),
  included_doctors     integer not null check (included_doctors between 1 and 200),
  -- null: sınırsız (anlaşmayla)
  max_doctors          integer check (max_doctors is null or max_doctors >= included_doctors),
  staff_per_doctor     integer not null check (staff_per_doctor between 0 and 50),
  storage_gb           integer not null check (storage_gb between 1 and 100000),
  on_sale              boolean not null default true,
  sort                 smallint not null default 0,
  updated_at           timestamptz not null default now(),
  updated_by           uuid references auth.users (id) on delete set null
);

alter table public.plans enable row level security;
create policy plans_select on public.plans for select to authenticated using (true);
grant select on public.plans to authenticated;

insert into public.plans (code, name, tagline, monthly_price, yearly_price, extra_doctor_monthly,
                          extra_doctor_yearly, included_doctors, max_doctors, staff_per_doctor,
                          storage_gb, sort)
values
  ('baslangic', 'Başlangıç', 'Tek hekimli muayenehane', 1250, 12500, null, null, 1, 1, 4, 10, 1),
  ('profesyonel', 'Profesyonel', '2–5 hekimli klinik', 2950, 29500, 750, 7500, 3, 5, 4, 50, 2),
  ('kurumsal', 'Kurumsal', 'Poliklinik, çok hekimli yapı', null, null, null, null, 6, null, 4, 200, 3);

-- Fiyat ve sınır geçmişi: ne zaman, kim, eski → yeni
create table private.plan_history (
  id         bigint generated always as identity primary key,
  plan_code  text not null references public.plans (code),
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users (id) on delete set null,
  old_values jsonb not null,
  new_values jsonb not null
);

-- -----------------------------------------------------------------------------
-- Kliniğin aboneliği. Klinik doğrudan okuyamaz; clinic_plan() ile özetini görür.
-- -----------------------------------------------------------------------------
create table public.clinic_subscriptions (
  clinic_id             uuid primary key references public.clinics (id) on delete cascade,
  plan_code             text not null references public.plans (code),
  status                public.subscription_status not null default 'deneme',
  period                public.billing_period not null default 'aylik',
  -- Ödenen hekim hakkı (dahil olanlar + ek hekimler)
  doctor_seats          integer not null default 1 check (doctor_seats between 1 and 500),
  trial_ends_at         timestamptz,
  -- Ödemenin geçerli olduğu son gün; sonraki ödeme bu tarihte
  paid_until            date,
  -- Anlaşılan fiyat (dönem başına, KDV hariç, dahil hekimler). null: teklif bekleniyor
  agreed_price          numeric(12, 2) check (agreed_price >= 0),
  agreed_extra_doctor   numeric(12, 2) check (agreed_extra_doctor >= 0),
  -- Bu tarihten sonraki ilk ödemede liste fiyatına geçilir (en az 30 gün önceden)
  reprice_on            date,
  discount_pct          smallint check (discount_pct between 1 and 100),
  discount_until        date,
  discount_note         text check (discount_note is null or length(discount_note) <= 120),
  -- Klinik bazında özel sınır (süreli ya da süresiz)
  doctor_limit_override integer check (doctor_limit_override between 1 and 500),
  staff_limit_override  integer check (staff_limit_override between 0 and 5000),
  override_until        date,
  -- Yalnızca panelde görünen not
  note                  text check (note is null or length(note) <= 500),
  cancelled_at          timestamptz,
  updated_at            timestamptz not null default now()
);

alter table public.clinic_subscriptions enable row level security;
-- Politika yok: istemci doğrudan okuyamaz/yazamaz.

-- Ödeme kayıtları (elle: havale/fatura). Otomatik ödeme gelince buraya yazılır.
create table private.subscription_payments (
  id          bigint generated always as identity primary key,
  clinic_id   uuid not null references public.clinics (id) on delete cascade,
  amount      numeric(12, 2),
  period      public.billing_period not null,
  covers_from date not null,
  covers_to   date not null,
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now(),
  note        text check (note is null or length(note) <= 200)
);

-- Yükseltme talepleri (klinikten panele)
create table public.upgrade_requests (
  id            uuid primary key default gen_random_uuid(),
  clinic_id     uuid not null references public.clinics (id) on delete cascade,
  member_id     uuid,
  kind          public.upgrade_kind not null,
  message       text check (message is null or length(message) <= 300),
  status        public.upgrade_status not null default 'bekliyor',
  created_at    timestamptz not null default now(),
  resolved_at   timestamptz,
  resolved_note text check (resolved_note is null or length(resolved_note) <= 300),
  foreign key (clinic_id, member_id) references public.clinic_members (clinic_id, id) on delete set null (member_id)
);
create index upgrade_requests_open_idx on public.upgrade_requests (clinic_id) where status = 'bekliyor';
alter table public.upgrade_requests enable row level security;

-- -----------------------------------------------------------------------------
-- Yardımcılar
-- -----------------------------------------------------------------------------
create function private.istanbul_today()
returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Europe/Istanbul')::date $$;

-- Gerçek durum: kayıtlı durum + tarihler.
--   deneme | deneme_bitti | aktif | gecikti | salt_okunur | iptal | durduruldu
create function private.subscription_state(p_clinic uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when c.suspended_at is not null then 'durduruldu'
    when s.clinic_id is null then 'aktif'
    when s.status = 'iptal' then 'iptal'
    when s.status = 'salt_okunur' then 'salt_okunur'
    when s.status = 'deneme' then
      case when s.trial_ends_at is null or s.trial_ends_at > now() then 'deneme' else 'deneme_bitti' end
    when s.paid_until is null or s.paid_until >= private.istanbul_today() then 'aktif'
    when private.istanbul_today() - s.paid_until <= 7 then 'gecikti'
    else 'salt_okunur'
  end
  from public.clinics c
  left join public.clinic_subscriptions s on s.clinic_id = c.id
  where c.id = p_clinic
$$;

create function private.clinic_writable(p_clinic uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.subscription_state(p_clinic) in ('deneme', 'aktif', 'gecikti'), false)
$$;

-- Üyenin sayıldığı grup: hekim | personel | null (sahip, tablet ya da rolsüz)
create function private.role_category(p_roles public.clinic_role[])
returns text
language sql immutable set search_path = ''
as $$
  select case
    when p_roles is null or cardinality(p_roles) = 0 then null
    when 'hekim' = any (p_roles) then 'hekim'
    when 'sahip' = any (p_roles) then null
    when 'ekran' = any (p_roles) then null
    else 'personel'
  end
$$;

-- Sınırlar ve doluluk. Aboneliği olmayan klinikte sınır yok (null).
create function private.clinic_limits(p_clinic uuid)
returns table (doctor_limit integer, staff_limit integer, doctors_used integer, staff_used integer)
language sql stable security definer set search_path = ''
as $$
  with lim as (
    select case when s.doctor_limit_override is not null
                     and (s.override_until is null or s.override_until >= private.istanbul_today())
                then s.doctor_limit_override else s.doctor_seats end as doctors,
           case when s.staff_limit_override is not null
                     and (s.override_until is null or s.override_until >= private.istanbul_today())
                then s.staff_limit_override end as staff_override,
           p.staff_per_doctor
      from public.clinic_subscriptions s
      join public.plans p on p.code = s.plan_code
     where s.clinic_id = p_clinic
  ), used as (
    select count(*) filter (where cat = 'hekim')::integer as doctors,
           count(*) filter (where cat = 'personel')::integer as staff
      from (select private.role_category(array_agg(r.role)) as cat
              from public.clinic_members m
              join public.member_roles r on r.member_id = m.id
             where m.clinic_id = p_clinic and m.status = 'aktif'
             group by m.id) x
  )
  select lim.doctors, coalesce(lim.staff_override, lim.doctors * lim.staff_per_doctor),
         used.doctors, used.staff
    from used left join lim on true
$$;

-- Dönem tutarı (KDV hariç): anlaşılan fiyat + ek hekimler, varsa indirim
create function private.subscription_amount(p_clinic uuid)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select round(
           (s.agreed_price
            + coalesce(s.agreed_extra_doctor, 0) * greatest(s.doctor_seats - p.included_doctors, 0))
           * case when s.discount_pct is not null
                       and (s.discount_until is null or s.discount_until >= private.istanbul_today())
                  then (100 - s.discount_pct) / 100.0 else 1 end, 2)
    from public.clinic_subscriptions s
    join public.plans p on p.code = s.plan_code
   where s.clinic_id = p_clinic
$$;

create function private.list_price(p_plan text, p_period public.billing_period)
returns table (base numeric, extra numeric)
language sql stable security definer set search_path = ''
as $$
  select case p_period when 'aylik' then monthly_price else yearly_price end,
         case p_period when 'aylik' then extra_doctor_monthly else extra_doctor_yearly end
    from public.plans where code = p_plan
$$;

-- Salt okunur klinikte yalnızca okuma yetkileri geçerlidir.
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
    and (perm like '%.oku'
         or perm in ('not.gizli', 'belge.anamnez', 'hasta.akis', 'odeme.tumu', 'rapor.kendi',
                     'kvkk.takip', 'stok.maliyet')
         or private.clinic_writable(m.clinic_id))
$$;

-- -----------------------------------------------------------------------------
-- Sınır denetimi: rol verilince, alınınca ya da üye yeniden aktif edilince.
-- Üyenin grubu değişmiyorsa (ör. resepsiyona asistan rolü eklemek) denetlenmez;
-- böylece sınırın üstündeki klinik ekleme yapamaz ama çıkarma/düzenleme yapabilir.
-- Sunucu işlemleri (seed, panel) auth.uid() olmadan çalışır ve denetlenmez.
-- -----------------------------------------------------------------------------
create function private.enforce_seat_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_member uuid;
  v_clinic uuid;
  v_roles  public.clinic_role[];
  v_before text;
  v_after  text;
  v_lim    record;
begin
  if (select auth.uid()) is null then
    return null;
  end if;

  if tg_table_name = 'clinic_members' then
    if not (old.status = 'pasif' and new.status = 'aktif') then
      return null;
    end if;
    v_member := new.id;
    v_clinic := new.clinic_id;
  elsif tg_op = 'INSERT' then
    v_member := new.member_id;
    v_clinic := new.clinic_id;
  else
    v_member := old.member_id;
    v_clinic := old.clinic_id;
  end if;

  if not exists (select 1 from public.clinic_members where id = v_member and status = 'aktif') then
    return null;
  end if;

  select array_agg(role) into v_roles from public.member_roles where member_id = v_member;
  v_after := private.role_category(v_roles);
  if tg_table_name = 'clinic_members' then
    v_before := null;
  elsif tg_op = 'INSERT' then
    v_before := private.role_category(array_remove(v_roles, new.role));
  else
    v_before := private.role_category(coalesce(v_roles, '{}') || old.role);
  end if;

  if v_after is null or v_after is not distinct from v_before then
    return null;
  end if;

  select * into v_lim from private.clinic_limits(v_clinic);
  if v_after = 'hekim' and v_lim.doctor_limit is not null and v_lim.doctors_used > v_lim.doctor_limit then
    raise exception 'Paketinizdeki hekim hakkı dolu (% / %). Yükseltme isteyebilirsiniz.',
      v_lim.doctor_limit, v_lim.doctor_limit using errcode = '23514';
  end if;
  if v_after = 'personel' and v_lim.staff_limit is not null and v_lim.staff_used > v_lim.staff_limit then
    raise exception 'Paketinizdeki personel hakkı dolu (% / %). Yükseltme isteyebilirsiniz.',
      v_lim.staff_limit, v_lim.staff_limit using errcode = '23514';
  end if;
  return null;
end;
$$;

create trigger member_roles_seat_limit after insert or delete on public.member_roles
  for each row execute function private.enforce_seat_limit();
create trigger clinic_members_seat_limit after update of status on public.clinic_members
  for each row execute function private.enforce_seat_limit();

-- Yeni klinik: varsayılan olarak 14 günlük Başlangıç denemesi
create function private.create_default_subscription()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.clinic_subscriptions (clinic_id, plan_code, status, doctor_seats,
                                           trial_ends_at, agreed_price, agreed_extra_doctor)
  select new.id, p.code, 'deneme', p.included_doctors, now() + interval '14 days',
         p.monthly_price, p.extra_doctor_monthly
    from public.plans p where p.code = 'baslangic'
  on conflict do nothing;
  return new;
end;
$$;
create trigger clinics_default_subscription after insert on public.clinics
  for each row execute function private.create_default_subscription();

-- Var olan klinikler: aktif Profesyonel (geliştirme veritabanı için)
insert into public.clinic_subscriptions (clinic_id, plan_code, status, doctor_seats, paid_until,
                                         agreed_price, agreed_extra_doctor)
select c.id, 'profesyonel', 'aktif', 3, private.istanbul_today() + 30, 2950, 750
  from public.clinics c
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Abonelik özeti (panel ve klinik aynı yapıyı kullanır; fiyatı yalnızca yetkili görür)
-- -----------------------------------------------------------------------------
create function private.subscription_json(p_clinic uuid, p_with_price boolean)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'plan_code', s.plan_code,
    'plan_name', p.name,
    'state', private.subscription_state(p_clinic),
    'period', s.period,
    'doctor_seats', s.doctor_seats,
    'included_doctors', p.included_doctors,
    'max_doctors', p.max_doctors,
    'storage_gb', p.storage_gb,
    'trial_ends_at', s.trial_ends_at,
    'paid_until', s.paid_until,
    'doctor_limit', l.doctor_limit,
    'staff_limit', l.staff_limit,
    'doctors_used', l.doctors_used,
    'staff_used', l.staff_used,
    'override_until', case when s.doctor_limit_override is not null or s.staff_limit_override is not null
                           then coalesce(s.override_until::text, 'süresiz') end,
    'open_requests', (select count(*) from public.upgrade_requests u
                       where u.clinic_id = p_clinic and u.status = 'bekliyor')
  ) || case when p_with_price then jsonb_build_object(
    'agreed_price', s.agreed_price,
    'agreed_extra_doctor', s.agreed_extra_doctor,
    'amount', private.subscription_amount(p_clinic),
    'list_price', (select base from private.list_price(s.plan_code, s.period)),
    'list_extra', (select extra from private.list_price(s.plan_code, s.period)),
    'reprice_on', s.reprice_on,
    'discount_pct', s.discount_pct,
    'discount_until', s.discount_until,
    'discount_note', s.discount_note,
    'doctor_limit_override', s.doctor_limit_override,
    'staff_limit_override', s.staff_limit_override,
    'override_until_date', s.override_until
  ) else '{}'::jsonb end
  from public.clinic_subscriptions s
  join public.plans p on p.code = s.plan_code
  cross join private.clinic_limits(p_clinic) l
  where s.clinic_id = p_clinic
$$;

-- Klinik tarafı: paket, durum, doluluk. Fiyat ve indirim yalnızca sahibe.
create function public.clinic_plan(p_clinic uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_member(p_clinic);
begin
  if v_me is null then
    raise exception 'Bu klinikte üyeliğiniz yok.' using errcode = '42501';
  end if;
  return private.subscription_json(p_clinic, private.member_has_role(v_me, 'sahip'));
end;
$$;

-- Sahip ya da yönetici yükseltme ister (salt okunurda da çalışır)
create function public.request_upgrade(p_clinic uuid, p_kind public.upgrade_kind, p_message text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_member(p_clinic);
begin
  if v_me is null
     or not (private.member_has_role(v_me, 'sahip') or private.member_has_role(v_me, 'yonetici')) then
    raise exception 'Yükseltmeyi sahip ya da yönetici isteyebilir.' using errcode = '42501';
  end if;
  if exists (select 1 from public.upgrade_requests
              where clinic_id = p_clinic and kind = p_kind and status = 'bekliyor') then
    raise exception 'Bu konuda bekleyen bir talebiniz var; sizi arayacağız.' using errcode = '23514';
  end if;
  insert into public.upgrade_requests (clinic_id, member_id, kind, message)
  values (p_clinic, v_me, p_kind, nullif(left(trim(coalesce(p_message, '')), 300), ''));
end;
$$;

-- -----------------------------------------------------------------------------
-- Kişi davet et. Sunucu fonksiyonu (invite-member) önce invite_precheck ile denetler,
-- hesabı bulur ya da açar, sonra add_member'ı çağıranın oturumuyla çalıştırır.
-- -----------------------------------------------------------------------------
create function private.check_invite(p_clinic uuid, p_roles public.clinic_role[])
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.clinic_role;
  v_cat  text := private.role_category(p_roles);
  v_lim  record;
begin
  if not private.has_permission(p_clinic, 'uye.yonet') then
    if private.current_member(p_clinic) is not null and not private.clinic_writable(p_clinic) then
      raise exception 'Klinik hesabı salt okunur; yeni kişi eklenemez.' using errcode = '42501';
    end if;
    raise exception 'Kişi eklemeyi sahip ve yönetici yapar.' using errcode = '42501';
  end if;
  if p_roles is null or cardinality(p_roles) = 0 then
    raise exception 'En az bir rol seçin.' using errcode = '22023';
  end if;
  foreach v_role in array p_roles loop
    if v_role in ('ekran', 'sahip') then
      raise exception 'Bu rol davetle verilmez.' using errcode = '22023';
    end if;
    if not private.can_manage_role(p_clinic, v_role) then
      raise exception 'Bu rolü verme yetkiniz yok.' using errcode = '42501';
    end if;
  end loop;
  select * into v_lim from private.clinic_limits(p_clinic);
  if v_cat = 'hekim' and v_lim.doctor_limit is not null and v_lim.doctors_used >= v_lim.doctor_limit then
    raise exception 'Paketinizdeki hekim hakkı dolu (% / %). Yükseltme isteyebilirsiniz.',
      v_lim.doctors_used, v_lim.doctor_limit using errcode = '23514';
  end if;
  if v_cat = 'personel' and v_lim.staff_limit is not null and v_lim.staff_used >= v_lim.staff_limit then
    raise exception 'Paketinizdeki personel hakkı dolu (% / %). Yükseltme isteyebilirsiniz.',
      v_lim.staff_used, v_lim.staff_limit using errcode = '23514';
  end if;
end;
$$;

create function public.invite_precheck(p_clinic uuid, p_roles public.clinic_role[])
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.check_invite(p_clinic, p_roles);
end;
$$;

create function public.add_member(p_clinic uuid, p_user uuid, p_name text, p_roles public.clinic_role[])
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_member uuid;
  v_status public.member_status;
  v_role   public.clinic_role;
begin
  perform private.check_invite(p_clinic, p_roles);
  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(p_name)) > 80 then
    raise exception 'Ad soyad yazın.' using errcode = '22023';
  end if;
  if exists (select 1 from private.platform_admins where user_id = p_user) then
    raise exception 'Bu e-posta kliniğe eklenemez.' using errcode = '22023';
  end if;
  select status into v_status from public.clinic_members where clinic_id = p_clinic and user_id = p_user;
  if found then
    if v_status = 'pasif' then
      raise exception 'Bu kişi ekipte pasif görünüyor; kişi kartından yeniden aktif edin.' using errcode = '23514';
    end if;
    raise exception 'Bu kişi zaten ekipte.' using errcode = '23514';
  end if;
  if exists (select 1 from public.clinic_members
              where user_id = p_user and status = 'aktif' and clinic_id <> p_clinic) then
    raise exception 'Bu e-posta başka bir kliniğe bağlı.' using errcode = '23514';
  end if;

  insert into public.clinic_members (clinic_id, user_id, display_name)
  values (p_clinic, p_user, trim(p_name))
  returning id into v_member;
  foreach v_role in array p_roles loop
    insert into public.member_roles (member_id, clinic_id, role)
    values (v_member, p_clinic, v_role)
    on conflict do nothing;
  end loop;
  return v_member;
end;
$$;

-- -----------------------------------------------------------------------------
-- Yönetici paneli
-- -----------------------------------------------------------------------------
create function private.require_platform_admin()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from private.platform_admins where user_id = (select auth.uid())) then
    raise exception 'Bu işlem yalnızca platform yöneticisi içindir.' using errcode = '42501';
  end if;
end;
$$;

-- Liste: abonelik özeti eklendi (dönüş tipi değiştiği için yeniden oluşturulur)
drop function public.platform_clinics();
create function public.platform_clinics()
returns table (
  id uuid, name text, created_at timestamptz, suspended_at timestamptz, suspended_note text,
  owner_name text, owner_email text, members integer, patients integer,
  appointments_30d integer, last_activity timestamptz, subscription jsonb, note text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select c.id, c.name, c.created_at, c.suspended_at, c.suspended_note,
         o.display_name, o.email::text,
         (select count(*)::integer from public.clinic_members m
           where m.clinic_id = c.id and m.status = 'aktif'),
         (select count(*)::integer from public.patients p where p.clinic_id = c.id),
         (select count(*)::integer from public.appointments a
           where a.clinic_id = c.id and a.starts_at >= now() - interval '30 days'
             and a.starts_at < now()),
         (select max(l.at) from public.audit_log l where l.clinic_id = c.id),
         private.subscription_json(c.id, true),
         s.note
    from public.clinics c
    left join public.clinic_subscriptions s on s.clinic_id = c.id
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

-- Yeni klinik: paket ve deneme süresi seçilir
drop function public.platform_create_clinic(text, uuid, text, boolean, integer);
create function public.platform_create_clinic(
  p_name text, p_owner_user uuid, p_owner_name text, p_owner_is_doctor boolean, p_chairs integer,
  p_plan text, p_trial_days integer
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
  v_member uuid;
  v_plan   public.plans;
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
  if p_trial_days is null or p_trial_days not between 0 and 60 then
    raise exception 'Deneme süresi 0 ile 60 gün arasında olmalı.' using errcode = '23514';
  end if;
  select * into v_plan from public.plans where code = p_plan;
  if not found then
    raise exception 'Paket bulunamadı.' using errcode = '23514';
  end if;
  if exists (select 1 from public.clinic_members where user_id = p_owner_user and status = 'aktif') then
    raise exception 'Bu e-posta zaten bir kliniğe bağlı.' using errcode = '23505';
  end if;
  if exists (select 1 from private.platform_admins where user_id = p_owner_user) then
    raise exception 'Platform yöneticisi hesabı klinik sahibi olamaz.' using errcode = '23514';
  end if;
  if exists (select 1 from public.clinics where lower(name) = lower(trim(p_name))) then
    raise exception 'Bu adla bir klinik zaten var.' using errcode = '23505';
  end if;

  insert into public.clinics (name) values (trim(p_name)) returning id into v_clinic;
  update public.clinic_subscriptions
     set plan_code = v_plan.code,
         status = case when p_trial_days > 0 then 'deneme' else 'aktif' end::public.subscription_status,
         trial_ends_at = case when p_trial_days > 0 then now() + make_interval(days => p_trial_days) end,
         paid_until = case when p_trial_days = 0 then private.istanbul_today() + 30 end,
         doctor_seats = v_plan.included_doctors,
         agreed_price = v_plan.monthly_price,
         agreed_extra_doctor = v_plan.extra_doctor_monthly,
         updated_at = now()
   where clinic_id = v_clinic;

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

-- Paketi ve fiyatı düzenle (liste fiyatı) — geçmişe yazılır
create function public.platform_save_plan(
  p_code text, p_name text, p_tagline text,
  p_monthly numeric, p_yearly numeric, p_extra_monthly numeric, p_extra_yearly numeric,
  p_included integer, p_max integer, p_staff_per_doctor integer, p_storage_gb integer,
  p_on_sale boolean
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_old public.plans;
  v_new public.plans;
begin
  perform private.require_platform_admin();
  select * into v_old from public.plans where code = p_code for update;
  if not found then
    raise exception 'Paket bulunamadı.' using errcode = 'P0002';
  end if;
  if (p_monthly is null) <> (p_yearly is null) then
    raise exception 'Aylık ve yıllık fiyatı birlikte girin ya da ikisini de boş bırakın (teklif ile).'
      using errcode = '23514';
  end if;
  if p_max is not null and p_max > p_included and (p_extra_monthly is null or p_extra_yearly is null)
     and p_monthly is not null then
    raise exception 'Ek hekim alınabiliyorsa ek hekim fiyatını girin.' using errcode = '23514';
  end if;

  update public.plans
     set name = trim(p_name), tagline = nullif(trim(coalesce(p_tagline, '')), ''),
         monthly_price = p_monthly, yearly_price = p_yearly,
         extra_doctor_monthly = p_extra_monthly, extra_doctor_yearly = p_extra_yearly,
         included_doctors = p_included, max_doctors = p_max,
         staff_per_doctor = p_staff_per_doctor, storage_gb = p_storage_gb,
         on_sale = coalesce(p_on_sale, true),
         updated_at = now(), updated_by = (select auth.uid())
   where code = p_code
  returning * into v_new;

  if to_jsonb(v_old) - 'updated_at' - 'updated_by' is distinct from to_jsonb(v_new) - 'updated_at' - 'updated_by' then
    insert into private.plan_history (plan_code, changed_by, old_values, new_values)
    select p_code, (select auth.uid()),
           (select jsonb_object_agg(k, to_jsonb(v_old) -> k) from jsonb_object_keys(to_jsonb(v_new)) k
             where to_jsonb(v_old) -> k is distinct from to_jsonb(v_new) -> k
               and k not in ('updated_at', 'updated_by')),
           (select jsonb_object_agg(k, to_jsonb(v_new) -> k) from jsonb_object_keys(to_jsonb(v_new)) k
             where to_jsonb(v_old) -> k is distinct from to_jsonb(v_new) -> k
               and k not in ('updated_at', 'updated_by'));
  end if;
end;
$$;

create function public.platform_plan_history()
returns table (id bigint, plan_code text, changed_at timestamptz, changed_by text,
               old_values jsonb, new_values jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select h.id, h.plan_code, h.changed_at, u.email::text, h.old_values, h.new_values
    from private.plan_history h
    left join auth.users u on u.id = h.changed_by
   order by h.changed_at desc
   limit 100;
end;
$$;

-- Kliniğin aboneliğini düzenle: paket, dönem, hekim hakkı, anlaşılan fiyat, indirim, özel sınır
create function public.platform_save_subscription(
  p_clinic uuid, p_plan text, p_period public.billing_period, p_doctor_seats integer,
  p_agreed_price numeric, p_agreed_extra numeric,
  p_discount_pct integer, p_discount_until date, p_discount_note text,
  p_doctor_override integer, p_staff_override integer, p_override_until date,
  p_note text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan public.plans;
begin
  perform private.require_platform_admin();
  select * into v_plan from public.plans where code = p_plan;
  if not found then
    raise exception 'Paket bulunamadı.' using errcode = '23514';
  end if;
  if p_doctor_seats is null or p_doctor_seats < v_plan.included_doctors
     or (v_plan.max_doctors is not null and p_doctor_seats > v_plan.max_doctors) then
    raise exception '% paketinde hekim hakkı % ile % arasında olmalı.', v_plan.name,
      v_plan.included_doctors, coalesce(v_plan.max_doctors::text, 'sınırsız') using errcode = '23514';
  end if;
  if p_discount_pct is not null and p_discount_pct not between 1 and 100 then
    raise exception 'İndirim yüzde 1 ile 100 arasında olmalı.' using errcode = '23514';
  end if;

  update public.clinic_subscriptions
     set plan_code = p_plan, period = p_period, doctor_seats = p_doctor_seats,
         agreed_price = p_agreed_price, agreed_extra_doctor = p_agreed_extra,
         discount_pct = p_discount_pct,
         discount_until = case when p_discount_pct is not null then p_discount_until end,
         discount_note = case when p_discount_pct is not null then nullif(trim(coalesce(p_discount_note, '')), '') end,
         doctor_limit_override = p_doctor_override, staff_limit_override = p_staff_override,
         override_until = case when coalesce(p_doctor_override, p_staff_override) is not null then p_override_until end,
         note = nullif(trim(coalesce(p_note, '')), ''),
         updated_at = now()
   where clinic_id = p_clinic;
  if not found then
    raise exception 'Klinik bulunamadı.' using errcode = 'P0002';
  end if;
end;
$$;

-- Durum: deneme uzat, aktif et, salt okunur, iptal
create function public.platform_set_subscription_status(
  p_clinic uuid, p_status public.subscription_status, p_trial_days integer
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_status = 'deneme' and (p_trial_days is null or p_trial_days not between 1 and 60) then
    raise exception 'Deneme süresi 1 ile 60 gün arasında olmalı.' using errcode = '23514';
  end if;
  update public.clinic_subscriptions s
     set status = p_status,
         trial_ends_at = case when p_status = 'deneme'
                              then greatest(coalesce(s.trial_ends_at, now()), now()) + make_interval(days => p_trial_days)
                              else s.trial_ends_at end,
         cancelled_at = case when p_status = 'iptal' then now() end,
         updated_at = now()
   where clinic_id = p_clinic;
  if not found then
    raise exception 'Klinik bulunamadı.' using errcode = 'P0002';
  end if;
end;
$$;

-- Ödeme alındı: bir dönem uzatır, aktif eder; planlanmış zam varsa uygular
create function public.platform_record_payment(p_clinic uuid, p_note text)
returns date
language plpgsql security definer set search_path = ''
as $$
declare
  v_sub   public.clinic_subscriptions;
  v_today date := private.istanbul_today();
  v_from  date;
  v_to    date;
  v_list  record;
begin
  perform private.require_platform_admin();
  select * into v_sub from public.clinic_subscriptions where clinic_id = p_clinic for update;
  if not found then
    raise exception 'Klinik bulunamadı.' using errcode = 'P0002';
  end if;
  if v_sub.agreed_price is null then
    raise exception 'Önce anlaşılan fiyatı girin.' using errcode = '23514';
  end if;

  -- Geciken ödemede dönem kaldığı yerden devam eder; çok eskiyse bugünden başlar
  v_from := case
    when v_sub.status = 'aktif' and v_sub.paid_until is not null and v_sub.paid_until >= v_today - 31
      then v_sub.paid_until + 1
    else v_today end;
  v_to := (v_from + case v_sub.period when 'aylik' then interval '1 month' else interval '1 year' end)::date - 1;

  if v_sub.reprice_on is not null and v_from >= v_sub.reprice_on then
    select * into v_list from private.list_price(v_sub.plan_code, v_sub.period);
    update public.clinic_subscriptions
       set agreed_price = v_list.base, agreed_extra_doctor = v_list.extra, reprice_on = null
     where clinic_id = p_clinic;
  end if;

  update public.clinic_subscriptions
     set status = 'aktif', paid_until = v_to, cancelled_at = null, updated_at = now()
   where clinic_id = p_clinic;

  insert into private.subscription_payments (clinic_id, amount, period, covers_from, covers_to,
                                             recorded_by, note)
  values (p_clinic, private.subscription_amount(p_clinic), v_sub.period, v_from, v_to,
          (select auth.uid()), nullif(trim(coalesce(p_note, '')), ''));
  return v_to;
end;
$$;

-- Yenilemede liste fiyatına geçir (en az 30 gün sonra) ya da planı geri al
create function public.platform_schedule_reprice(p_clinic uuid, p_enable boolean)
returns date
language plpgsql security definer set search_path = ''
as $$
declare
  v_on date;
begin
  perform private.require_platform_admin();
  update public.clinic_subscriptions
     set reprice_on = case when p_enable
                           then greatest(coalesce(paid_until + 1, private.istanbul_today()),
                                         private.istanbul_today() + 30) end,
         updated_at = now()
   where clinic_id = p_clinic
  returning reprice_on into v_on;
  if not found then
    raise exception 'Klinik bulunamadı.' using errcode = 'P0002';
  end if;
  return v_on;
end;
$$;

create function public.platform_payments(p_clinic uuid)
returns table (id bigint, amount numeric, period public.billing_period, covers_from date,
               covers_to date, recorded_at timestamptz, note text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select p.id, p.amount, p.period, p.covers_from, p.covers_to, p.recorded_at, p.note
    from private.subscription_payments p
   where p.clinic_id = p_clinic
   order by p.recorded_at desc
   limit 24;
end;
$$;

create function public.platform_upgrade_requests()
returns table (id uuid, clinic_id uuid, clinic_name text, member_name text, kind public.upgrade_kind,
               message text, status public.upgrade_status, created_at timestamptz,
               resolved_at timestamptz, resolved_note text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select u.id, u.clinic_id, c.name, m.display_name, u.kind, u.message, u.status, u.created_at,
         u.resolved_at, u.resolved_note
    from public.upgrade_requests u
    join public.clinics c on c.id = u.clinic_id
    left join public.clinic_members m on m.id = u.member_id
   where u.status = 'bekliyor' or u.resolved_at > now() - interval '30 days'
   order by (u.status = 'bekliyor') desc, u.created_at desc;
end;
$$;

create function public.platform_resolve_upgrade(p_id uuid, p_status public.upgrade_status, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_status = 'bekliyor' then
    raise exception 'Talebi tamamlandı ya da reddedildi olarak kapatın.' using errcode = '22023';
  end if;
  update public.upgrade_requests
     set status = p_status, resolved_at = now(),
         resolved_note = nullif(trim(coalesce(p_note, '')), '')
   where id = p_id and status = 'bekliyor';
  if not found then
    raise exception 'Talep bulunamadı ya da zaten kapatılmış.' using errcode = 'P0002';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Yetkiler
-- -----------------------------------------------------------------------------
revoke execute on function
  public.clinic_plan(uuid),
  public.request_upgrade(uuid, public.upgrade_kind, text),
  public.invite_precheck(uuid, public.clinic_role[]),
  public.add_member(uuid, uuid, text, public.clinic_role[]),
  public.platform_clinics(),
  public.platform_create_clinic(text, uuid, text, boolean, integer, text, integer),
  public.platform_save_plan(text, text, text, numeric, numeric, numeric, numeric, integer, integer, integer, integer, boolean),
  public.platform_plan_history(),
  public.platform_save_subscription(uuid, text, public.billing_period, integer, numeric, numeric, integer, date, text, integer, integer, date, text),
  public.platform_set_subscription_status(uuid, public.subscription_status, integer),
  public.platform_record_payment(uuid, text),
  public.platform_schedule_reprice(uuid, boolean),
  public.platform_payments(uuid),
  public.platform_upgrade_requests(),
  public.platform_resolve_upgrade(uuid, public.upgrade_status, text)
from public, anon;

grant execute on function
  public.clinic_plan(uuid),
  public.request_upgrade(uuid, public.upgrade_kind, text),
  public.invite_precheck(uuid, public.clinic_role[]),
  public.add_member(uuid, uuid, text, public.clinic_role[]),
  public.platform_clinics(),
  public.platform_save_plan(text, text, text, numeric, numeric, numeric, numeric, integer, integer, integer, integer, boolean),
  public.platform_plan_history(),
  public.platform_save_subscription(uuid, text, public.billing_period, integer, numeric, numeric, integer, date, text, integer, integer, date, text),
  public.platform_set_subscription_status(uuid, public.subscription_status, integer),
  public.platform_record_payment(uuid, text),
  public.platform_schedule_reprice(uuid, boolean),
  public.platform_payments(uuid),
  public.platform_upgrade_requests(),
  public.platform_resolve_upgrade(uuid, public.upgrade_status, text)
to authenticated;

revoke execute on function public.platform_create_clinic(text, uuid, text, boolean, integer, text, integer)
  from authenticated;
grant execute on function public.platform_create_clinic(text, uuid, text, boolean, integer, text, integer)
  to service_role;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.clinics_with(text) to authenticated;
