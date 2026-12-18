-- =============================================================================
-- Deneme klinikleri
--   * Yönetici yeni kliniği "örnek verilerle" açabilir (sahte hastalar, randevular, fiyatlar, stok…).
--   * Klinik sahibi örnek verileri tek düğmeyle temizler (satın aldıktan sonra).
--   * Yönetici bir kliniği tüm verisiyle siler (deneme bitti, satın alınmadı).
-- Örnek kayıtların "kök"leri private.sample_records'ta tutulur; temizlerken bunlara bağlı
-- her şey (aday sonradan eklemiş olsa da) silinir.
-- =============================================================================

create table private.sample_records (
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  tbl       text not null check (tbl in ('patients', 'price_list_items', 'stock_items', 'tasks')),
  id        uuid not null,
  primary key (tbl, id)
);
create index sample_records_clinic_idx on private.sample_records (clinic_id);
alter table private.sample_records enable row level security;

-- Toplu silmede (örnek temizleme, klinik silme) iki koruma tetikleyicisi devre dışı kalır:
-- "kasası kapatılmış güne dokunulamaz" ve "klinikte en az bir sahip kalmalı".
-- Ayar yalnızca bu dosyadaki fonksiyonların içinde, işlem süresince açılır.
create or replace function private.ensure_owner_remains()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  -- Fonksiyon iki tabloda kullanıldığı için alanlara jsonb üzerinden erişilir.
  v_old    jsonb := to_jsonb(old);
  v_new    jsonb := case when tg_op = 'UPDATE' then to_jsonb(new) end;
  v_clinic uuid := (v_old ->> 'clinic_id')::uuid;
  v_member uuid := coalesce(v_old ->> 'member_id', v_old ->> 'id')::uuid;
begin
  if coalesce(current_setting('dentumi.bulk_delete', true), '') = 'on' then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'member_roles' and v_old ->> 'role' <> 'sahip' then
    return old;
  end if;
  if tg_table_name = 'clinic_members'
     and not (v_old ->> 'status' = 'aktif' and v_new ->> 'status' = 'pasif'
              and private.member_has_role(v_member, 'sahip')) then
    return new;
  end if;
  if not exists (
    select 1 from public.member_roles r
    join public.clinic_members m on m.id = r.member_id
    where r.clinic_id = v_clinic and r.role = 'sahip' and m.status = 'aktif'
      and r.member_id <> v_member
  ) then
    raise exception 'Klinikte en az bir aktif sahip kalmalı.' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$function$;

create or replace function private.payments_respect_cash_closing()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_day date;
begin
  if coalesce(current_setting('dentumi.bulk_delete', true), '') = 'on' and tg_op = 'DELETE' then
    return old;
  end if;
  if tg_op = 'UPDATE'
     and new.amount is not distinct from old.amount
     and new.method is not distinct from old.method
     and new.paid_on is not distinct from old.paid_on
     and new.cancelled_at is not distinct from old.cancelled_at
     and new.clinic_id is not distinct from old.clinic_id then
    return new; -- nakit tutarını etkilemeyen değişiklik (ör. fatura işareti)
  end if;

  select c.day into v_day
    from public.cash_closings c
   where c.reopened_at is null
     and ((tg_op <> 'DELETE' and new.method = 'nakit' and c.clinic_id = new.clinic_id and c.day = new.paid_on)
       or (tg_op <> 'INSERT' and old.method = 'nakit' and c.clinic_id = old.clinic_id and c.day = old.paid_on))
   limit 1;
  if v_day is not null then
    raise exception '% günü kasası kapatıldı; o güne ait nakit ödeme eklenemez ya da değiştirilemez. Sahip ya da yönetici Kasa ekranından kasayı yeniden açabilir.',
      to_char(v_day, 'DD.MM.YYYY') using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$function$;

-- Verilen kayıtları ve onlara (NO ACTION / RESTRICT yabancı anahtarla) bağlı her şeyi siler.
-- CASCADE ve SET NULL bağlantıları veritabanına bırakılır.
create or replace function private.delete_tree(p_table regclass, p_ids uuid[], p_depth int default 0)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  fk record;
  v_child uuid[];
  v_has_id boolean;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  if p_depth > 12 then
    raise exception 'Silinecek kayıtların bağlantıları çok derin.' using errcode = '54001';
  end if;
  for fk in
    -- Bileşik anahtarlarda (clinic_id, patient_id gibi) üst tablonun "id" sütununa bakan sütun alınır
    select c.conrelid::regclass as child, a.attname as col
      from pg_constraint c
      cross join lateral unnest(c.conkey, c.confkey) as k(child_col, parent_col)
      join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = k.parent_col and pa.attname = 'id'
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.child_col
     where c.contype = 'f' and c.confrelid = p_table
       and c.confdeltype in ('a', 'r') and c.conrelid <> p_table
  loop
    select exists (select 1 from pg_attribute b
                    where b.attrelid = fk.child and b.attname = 'id' and not b.attisdropped)
      into v_has_id;
    if v_has_id then
      execute format('select coalesce(array_agg(id), ''{}'') from %s where %I = any($1)', fk.child, fk.col)
        into v_child using p_ids;
      perform private.delete_tree(fk.child, v_child, p_depth + 1);
    else
      execute format('delete from %s where %I = any($1)', fk.child, fk.col) using p_ids;
    end if;
  end loop;
  execute format('delete from %s where id = any($1)', p_table) using p_ids;
end;
$$;
revoke all on function private.delete_tree(regclass, uuid[], int) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Örnek veriler (hepsi SAHTE). Tarihler açıldığı güne göre üretilir (bugünün akışı dolu görünsün).
-- Randevu ve tedaviler sahibin adına girilir; sahip hekim değilse bunlar atlanır.
-- -----------------------------------------------------------------------------
create or replace function private.create_sample_data(p_clinic uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_member uuid;
  v_user   uuid;
  v_doctor boolean;
  v_chairs uuid[];
  v_p      uuid[] := array(select gen_random_uuid() from generate_series(1, 6));
  v_price  uuid[] := array(select gen_random_uuid() from generate_series(1, 8));
  v_stock  uuid[] := array(select gen_random_uuid() from generate_series(1, 5));
  v_today  date := private.istanbul_today();
  r        record;
  v_id     uuid;
  v_start  timestamptz;
begin
  if exists (select 1 from private.sample_records where clinic_id = p_clinic) then
    raise exception 'Bu klinikte örnek veriler zaten var.' using errcode = '23505';
  end if;
  select m.id, m.user_id into v_member, v_user
    from public.clinic_members m
    join public.member_roles mr on mr.member_id = m.id and mr.role = 'sahip'
   where m.clinic_id = p_clinic and m.status = 'aktif'
   order by m.created_at
   limit 1;
  if v_member is null then
    raise exception 'Klinik sahibi bulunamadı.' using errcode = '23514';
  end if;
  v_doctor := private.member_has_role(v_member, 'hekim');
  select array_agg(id order by name) into v_chairs from public.chairs where clinic_id = p_clinic;

  -- Hastalar
  insert into public.patients (id, clinic_id, first_name, last_name, phone, email, birth_date, gender, admin_note, created_by, created_at)
  values
    (v_p[1], p_clinic, 'Ayşe',   'Yıldız',  '0500 000 00 01', 'ayse@ornek.test', '1988-04-12', 'kadin', 'Örnek hasta', v_user, now() - interval '300 days'),
    (v_p[2], p_clinic, 'Mehmet', 'Kaya',    '0500 000 00 02', null, '1975-09-30', 'erkek', 'Örnek hasta', v_user, now() - interval '200 days'),
    (v_p[3], p_clinic, 'Zeynep', 'Demir',   '0500 000 00 03', null, '2001-01-22', 'kadin', 'Örnek hasta', v_user, now() - interval '60 days'),
    (v_p[4], p_clinic, 'Ali',    'Çelik',   '0500 000 00 04', null, '1962-07-05', 'erkek', 'Örnek hasta', v_user, now() - interval '400 days'),
    (v_p[5], p_clinic, 'Elif',   'Şahin',   '0500 000 00 05', null, '2016-12-01', 'kadin', 'Örnek hasta · Veli ile birlikte geliyor.', v_user, now() - interval '90 days'),
    (v_p[6], p_clinic, 'Can',    'Aydın',   '0500 000 00 06', null, '1993-03-17', 'erkek', 'Örnek hasta', v_user, now() - interval '30 days');
  insert into private.sample_records (clinic_id, tbl, id) select p_clinic, 'patients', unnest(v_p);

  insert into public.patient_medical (patient_id, clinic_id, allergies, conditions) values
    (v_p[1], p_clinic, '{Penisilin}', '{}'),
    (v_p[2], p_clinic, '{}', '{Hipertansiyon,"Kan sulandırıcı kullanıyor"}'),
    (v_p[4], p_clinic, '{}', '{"Diyabet (Tip 2)"}');

  -- Fiyat listesi (SAHTE tutarlar, kuruş)
  insert into public.price_list_items (id, clinic_id, name, amount, updated_by) values
    (v_price[1], p_clinic, 'Kontrol muayenesi',    50000, v_user),
    (v_price[2], p_clinic, 'Diş taşı temizliği',  150000, v_user),
    (v_price[3], p_clinic, 'Dolgu',               250000, v_user),
    (v_price[4], p_clinic, 'Kanal tedavisi',      600000, v_user),
    (v_price[5], p_clinic, 'Diş çekimi',          200000, v_user),
    (v_price[6], p_clinic, 'Panoramik röntgen',    75000, v_user),
    (v_price[7], p_clinic, 'İmplant',            2500000, v_user),
    (v_price[8], p_clinic, 'Kron (zirkonyum)',    900000, v_user);
  insert into private.sample_records (clinic_id, tbl, id) select p_clinic, 'price_list_items', unnest(v_price);

  if v_doctor then
    -- Randevular: geçen günler, bugün (sabah/öğle/akşam) ve önümüzdeki günler
    for r in
      select * from (values
        (-6, '10:00', 4, 1, 45, 'muayene', 'İmplant değerlendirmesi'),
        (-3, '14:30', 6, 2, 30, 'kontrol', 'Kontrol muayenesi'),
        (-1, '11:00', 2, 1, 30, 'tedavi',  'Dolgu'),
        ( 0, '09:30', 1, 1, 30, 'kontrol', 'Kontrol muayenesi'),
        ( 0, '11:00', 2, 2, 45, 'tedavi',  'Diş taşı temizliği'),
        ( 0, '13:30', 3, 1, 60, 'tedavi',  'Kanal tedavisi (2. seans)'),
        ( 0, '16:00', 5, 2, 30, 'kontrol', 'Fissür örtücü kontrolü'),
        ( 0, '18:00', 6, 1, 30, 'muayene', 'Panoramik röntgen'),
        ( 1, '10:00', 4, 1, 30, 'kontrol', 'İmplant kontrolü'),
        ( 2, '10:00', 6, 2, 30, 'tedavi',  'Dolgu'),
        ( 2, '15:00', 3, 1, 60, 'tedavi',  'Kanal tedavisi (3. seans)'),
        ( 3, '15:30', 1, 2, 45, 'tedavi',  'Dolgu'),
        ( 5, '10:00', 4, 1, 90, 'tedavi',  'İmplant cerrahisi'),
        ( 9, '09:30', 3, 1, 45, 'tedavi',  'Kron ölçüsü')
      ) as t(day_offset, start_time, patient_no, chair_no, minutes, visit, procedure)
    loop
      v_start := ((v_today + r.day_offset) + r.start_time::time) at time zone 'Europe/Istanbul';
      insert into public.appointments (clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at,
                                       visit_type, status, created_by, created_at)
      values (p_clinic, v_p[r.patient_no], v_member,
              v_chairs[1 + (r.chair_no - 1) % cardinality(v_chairs)],
              v_start, v_start + make_interval(mins => r.minutes), r.visit::public.visit_type,
              (case when v_start < now() then 'tamamlandi' else 'onaylandi' end)::public.appointment_status,
              v_user, least(now(), v_start - interval '3 days'))
      returning id into v_id;
      insert into public.appointment_clinical (appointment_id, clinic_id, procedure)
      values (v_id, p_clinic, r.procedure);
    end loop;

    -- Yapılan tedaviler (tamamlanınca ücret hastanın hesabına kendiliğinden yazılır)
    insert into public.treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth,
                                   status, price_item_id, amount, created_by)
    values
      (p_clinic, v_p[1], v_member, v_today - 25, 'Kontrol muayenesi',  null, 'tamamlandi', v_price[1],  50000, v_user),
      (p_clinic, v_p[2], v_member, v_today - 30, 'Diş taşı temizliği', null, 'tamamlandi', v_price[2], 150000, v_user),
      (p_clinic, v_p[2], v_member, v_today - 6,  'Dolgu',              '46', 'tamamlandi', v_price[3], 250000, v_user),
      (p_clinic, v_p[3], v_member, v_today - 20, 'Kanal tedavisi',     '36', 'tamamlandi', v_price[4], 600000, v_user),
      (p_clinic, v_p[6], v_member, v_today - 3,  'Diş çekimi',         '38', 'tamamlandi', v_price[5], 200000, v_user),
      (p_clinic, v_p[5], v_member, v_today - 2,  'Dolgu',              '75', 'tamamlandi', v_price[3], 250000, v_user);
    -- Planlanan tedaviler
    insert into public.treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth,
                                   status, price_item_id, amount, created_by)
    values
      (p_clinic, v_p[3], v_member, v_today + 9, 'Kron (zirkonyum)',  '36', 'planlandi', v_price[8],  900000, v_user),
      (p_clinic, v_p[4], v_member, v_today + 5, 'İmplant',           '46', 'planlandi', v_price[7], 2500000, v_user),
      (p_clinic, v_p[1], v_member, v_today + 3, 'Dolgu',             '27', 'planlandi', v_price[3],  250000, v_user);

    -- Hasta notları
    insert into public.patient_notes (clinic_id, patient_id, kind, body, teeth, important, author_member_id, created_at)
    values
      (p_clinic, v_p[3], 'klinik',
       E'Şikâyet: Sol alt bölgede sıcak-soğuk hassasiyeti.\nBulgu: 36 derin çürük, perküsyon (+).\nPlan: Kanal tedavisi, ardından zirkonyum kron.',
       '{36}', true, v_member, now() - interval '20 days'),
      (p_clinic, v_p[4], 'klinik',
       E'İmplant değerlendirmesi: 46 bölgesinde yeterli kemik hacmi var.\nDiyabet kontrol altında; cerrahi öncesi kan şekeri değeri istenecek.',
       '{46}', true, v_member, now() - interval '5 days'),
      (p_clinic, v_p[1], 'randevu', 'Hatırlatma için SMS yerine telefonla aranmayı tercih ediyor.',
       '{}', false, v_member, now() - interval '40 days');
  end if;

  -- Tahsilatlar
  insert into public.patient_payments (clinic_id, patient_id, amount, method, paid_on, received_by, created_at) values
    (p_clinic, v_p[2], 150000, 'havale',      v_today - 30, v_user, (v_today - 30) + time '11:30'),
    (p_clinic, v_p[3], 300000, 'kredi_karti', v_today - 20, v_user, (v_today - 20) + time '11:30'),
    (p_clinic, v_p[6], 200000, 'nakit',       v_today - 3,  v_user, (v_today - 3) + time '11:30'),
    (p_clinic, v_p[1],  50000, 'nakit',       v_today - 1,  v_user, (v_today - 1) + time '11:30');

  -- Görevler
  with t as (
    insert into public.tasks (clinic_id, title, due_date, priority, assignee_member_id, assigned_by, created_by, created_at)
    values
      (p_clinic, 'Yarınki randevular için hatırlatma listesi hazırla', v_today,     'yuksek', v_member, v_member, v_user, now() - interval '1 day'),
      (p_clinic, 'Sterilizasyon cihazı haftalık kontrolü',             v_today,     'normal', v_member, v_member, v_user, now() - interval '1 day'),
      (p_clinic, 'Sarf malzeme siparişini gözden geçir',               v_today + 2, 'normal', v_member, v_member, v_user, now() - interval '1 day')
    returning id
  )
  insert into private.sample_records (clinic_id, tbl, id) select p_clinic, 'tasks', id from t;

  -- Stok
  insert into public.stock_items (id, clinic_id, name, category, unit, pack_name, pack_size, min_level, track_lots, supplier, updated_by) values
    (v_stock[1], p_clinic, 'Muayene eldiveni (M)', 'sarf',          'kutu',    null,   1,  3, false, 'Örnek Medikal', v_user),
    (v_stock[2], p_clinic, 'Cerrahi maske',        'sarf',          'kutu',    null,   1,  2, false, 'Örnek Medikal', v_user),
    (v_stock[3], p_clinic, 'Artikain anestezik',   'anestezik',     'karpül', 'kutu', 50, 40, true,  'Örnek Ecza',    v_user),
    (v_stock[4], p_clinic, 'Kompozit A2',          'dolgu',         'şırınga', null,   1,  5, true,  'Örnek Dental',  v_user),
    (v_stock[5], p_clinic, 'Sterilizasyon poşeti', 'sterilizasyon', 'adet',   'paket', 200, 300, false, 'Örnek Medikal', v_user);
  insert into private.sample_records (clinic_id, tbl, id) select p_clinic, 'stock_items', unnest(v_stock);

  insert into public.stock_movements (clinic_id, item_id, kind, quantity, lot_no, expiry_date, note, created_by, created_at) values
    (p_clinic, v_stock[1], 'giris',      5, null,       null,          'Açılış stoğu', v_user, now() - interval '14 days'),
    (p_clinic, v_stock[1], 'kullanim',  -3, null,       null,          null,           v_user, now() - interval '4 days'),
    (p_clinic, v_stock[2], 'giris',      5, null,       null,          'Açılış stoğu', v_user, now() - interval '14 days'),
    (p_clinic, v_stock[3], 'giris',    100, 'ART-2401', v_today + 20,  'Açılış stoğu', v_user, now() - interval '14 days'),
    (p_clinic, v_stock[3], 'kullanim', -64, 'ART-2401', null,          null,           v_user, now() - interval '4 days'),
    (p_clinic, v_stock[4], 'giris',      8, 'KMP-77',   v_today + 180, 'Açılış stoğu', v_user, now() - interval '14 days'),
    (p_clinic, v_stock[4], 'kullanim',  -5, 'KMP-77',   null,          null,           v_user, now() - interval '4 days'),
    (p_clinic, v_stock[5], 'giris',    600, null,       null,          'Açılış stoğu', v_user, now() - interval '14 days');
end;
$$;
revoke all on function private.create_sample_data(uuid) from public, anon, authenticated;

-- Sunucu fonksiyonu (admin-create-clinic) çağırır
create or replace function public.platform_add_sample_data(p_clinic uuid)
returns void
language sql
security definer
set search_path to ''
as $$ select private.create_sample_data(p_clinic) $$;
revoke all on function public.platform_add_sample_data(uuid) from public, anon, authenticated;
grant execute on function public.platform_add_sample_data(uuid) to service_role;

-- Klinikte kaç örnek hasta kaldı (Ayarlar › Klinik ekranı için; yalnızca üyeler)
create or replace function public.sample_data_count(p_clinic uuid)
returns integer
language sql
stable
security definer
set search_path to ''
as $$
  select case when private.current_member(p_clinic) is null then 0 else (
    select count(*)::int from private.sample_records s
     where s.clinic_id = p_clinic and s.tbl = 'patients'
       and exists (select 1 from public.patients p where p.id = s.id)
  ) end
$$;
revoke all on function public.sample_data_count(uuid) from public, anon;
grant execute on function public.sample_data_count(uuid) to authenticated;

-- Örnek verileri temizle (yalnızca klinik sahibi). Örnek hastalar ve onlara bağlı her şey
-- (randevu, tedavi, ödeme, not…), örnek stok kalemleri ve görevler silinir. Örnek fiyatlar,
-- gerçek bir kayıtta kullanılmadıysa silinir; kullanıldıysa listede kalır.
create or replace function public.clear_sample_data(p_clinic uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_me    uuid := private.current_member(p_clinic);
  v_ids   uuid[];
  v_count integer;
  v_price uuid;
begin
  if v_me is null or not private.member_has_role(v_me, 'sahip') then
    raise exception 'Örnek verileri yalnızca klinik sahibi temizleyebilir.' using errcode = '42501';
  end if;
  perform set_config('dentumi.bulk_delete', 'on', true);

  v_ids := array(select id from private.sample_records where clinic_id = p_clinic and tbl = 'patients');
  v_count := (select count(*) from public.patients where id = any(v_ids));
  perform private.delete_tree('public.patients', v_ids);

  v_ids := array(select id from private.sample_records where clinic_id = p_clinic and tbl = 'stock_items');
  perform private.delete_tree('public.stock_items', v_ids);

  v_ids := array(select id from private.sample_records where clinic_id = p_clinic and tbl = 'tasks');
  perform private.delete_tree('public.tasks', v_ids);

  for v_price in select id from private.sample_records where clinic_id = p_clinic and tbl = 'price_list_items' loop
    begin
      delete from public.price_list_items where id = v_price;
    exception when foreign_key_violation then
      null; -- gerçek bir kayıtta kullanılmış: kalsın
    end;
  end loop;

  delete from private.sample_records where clinic_id = p_clinic;
  perform set_config('dentumi.bulk_delete', 'off', true);
  return v_count;
end;
$$;
revoke all on function public.clear_sample_data(uuid) from public, anon;
grant execute on function public.clear_sample_data(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Klinik silme (yalnızca sunucu fonksiyonu admin-delete-clinic çağırır)
-- -----------------------------------------------------------------------------

-- Kliniğin depodaki dosyaları (yollar klinik kimliğiyle başlar)
create or replace function public.platform_clinic_files(p_clinic uuid)
returns table (bucket text, path text)
language sql
stable
security definer
set search_path to ''
as $$
  select o.bucket_id, o.name from storage.objects o
   where (storage.foldername(o.name))[1] = p_clinic::text
$$;
revoke all on function public.platform_clinic_files(uuid) from public, anon, authenticated;
grant execute on function public.platform_clinic_files(uuid) to service_role;

-- Kliniğin tüm kayıtlarını siler. Yanlışlıkla silmeye karşı kliniğin adı aynen verilmelidir
-- (baş/son boşluklar yok sayılır). Yalnızca bu klinikte üyeliği olan (başka kliniği olmayan,
-- platform yöneticisi olmayan) kullanıcıların kimliklerini döner; sunucu fonksiyonu
-- onların hesaplarını da kapatır.
create or replace function public.platform_delete_clinic(p_clinic uuid, p_confirm_name text)
returns uuid[]
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_users uuid[];
  v_left  text[];
  v_next  text[];
  v_sql   text;
  v_err   text;
begin
  if not exists (select 1 from public.clinics where id = p_clinic) then
    raise exception 'Klinik bulunamadı.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.clinics
                  where id = p_clinic and trim(name) = trim(coalesce(p_confirm_name, ''))) then
    raise exception 'Klinik adı eşleşmiyor. Silmek için adı aynen yazın.' using errcode = '22023';
  end if;
  perform set_config('dentumi.bulk_delete', 'on', true);

  v_users := array(
    select distinct m.user_id from public.clinic_members m
     where m.clinic_id = p_clinic
       and not exists (select 1 from public.clinic_members o
                        where o.user_id = m.user_id and o.clinic_id <> p_clinic)
       and not exists (select 1 from private.platform_admins a where a.user_id = m.user_id)
  );

  -- clinic_id taşıyan her tablo; birbirine bağlı olanlar sıra tutana kadar yeniden denenir
  v_left := array(
    select format('delete from %I.%I where clinic_id = $1', n.nspname, c.relname)
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'clinic_id' and not a.attisdropped
     where c.relkind = 'r' and n.nspname in ('public', 'private')
       and c.relname <> 'audit_log'
  );
  while cardinality(v_left) > 0 loop
    v_next := '{}';
    foreach v_sql in array v_left loop
      begin
        execute v_sql using p_clinic;
      exception when foreign_key_violation then
        v_next := v_next || v_sql;
        v_err := sqlerrm;
      end;
    end loop;
    if cardinality(v_next) = cardinality(v_left) then
      raise exception 'Klinik silinemedi: %', v_err using errcode = '23503';
    end if;
    v_left := v_next;
  end loop;

  delete from public.clinics where id = p_clinic;
  delete from public.audit_log where clinic_id = p_clinic;
  perform set_config('dentumi.bulk_delete', 'off', true);
  return v_users;
end;
$$;
revoke all on function public.platform_delete_clinic(uuid, text) from public, anon, authenticated;
grant execute on function public.platform_delete_clinic(uuid, text) to service_role;
