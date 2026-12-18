-- Örnek randevular kliniğin çalışma günlerine düşsün (ör. Pazar kapalıysa Pazar'a randevu konmaz;
-- Pazar açık klinikte Pazar da kullanılır). Gün kaymaları artık "çalışma günü" olarak sayılır.

-- p_from'dan p_n çalışma günü ileri (eksi ise geri) gider. p_n = 0: p_from çalışma günüyse
-- kendisi, değilse sonraki ilk çalışma günü. p_days ISO gün numaraları (1 = Pazartesi … 7 = Pazar).
create or replace function private.shift_working_days(p_from date, p_n int, p_days smallint[])
returns date
language plpgsql
immutable
set search_path to ''
as $$
declare
  v_day  date := p_from;
  v_step int := case when p_n < 0 then -1 else 1 end;
  v_left int := abs(p_n);
begin
  if p_days is null or cardinality(p_days) = 0 then
    return p_from + p_n;
  end if;
  if p_n = 0 then
    while not (extract(isodow from v_day)::smallint = any (p_days)) loop
      v_day := v_day + 1;
    end loop;
    return v_day;
  end if;
  while v_left > 0 loop
    v_day := v_day + v_step;
    if extract(isodow from v_day)::smallint = any (p_days) then
      v_left := v_left - 1;
    end if;
  end loop;
  return v_day;
end;
$$;
revoke all on function private.shift_working_days(date, int, smallint[]) from public, anon, authenticated;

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
  v_days   smallint[];
  v_day    date;
  v_base   date;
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
  select coalesce(nullif(working_days, '{}'), '{1,2,3,4,5,6}') into v_days from public.clinics where id = p_clinic;
  -- Bugün kapalıysa "bugünün" randevuları ilk açık güne konur; diğer kaymalar o günden sayılır
  v_base := private.shift_working_days(v_today, 0, v_days);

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
      v_day := private.shift_working_days(v_base, r.day_offset, v_days);
      v_start := (v_day + r.start_time::time) at time zone 'Europe/Istanbul';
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
      (p_clinic, v_p[3], v_member, private.shift_working_days(v_base, 9, v_days), 'Kron (zirkonyum)', '36', 'planlandi', v_price[8],  900000, v_user),
      (p_clinic, v_p[4], v_member, private.shift_working_days(v_base, 5, v_days), 'İmplant',          '46', 'planlandi', v_price[7], 2500000, v_user),
      (p_clinic, v_p[1], v_member, private.shift_working_days(v_base, 3, v_days), 'Dolgu',            '27', 'planlandi', v_price[3],  250000, v_user);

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
