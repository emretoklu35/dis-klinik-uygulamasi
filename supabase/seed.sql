-- =============================================================================
-- SAHTE DEMO VERİSİ — YALNIZCA YEREL GELİŞTİRME
-- İsimler, telefonlar, e-postalar ve sağlık bilgileri uydurmadır.
-- Gerçek hasta verisi bu dosyaya ASLA eklenmez.
--
-- Demo kullanıcılar (tümünün şifresi aşağıdaki v_password değeridir):
--   sahip.hekim@demo.test   → sahip + hekim  (Dr. Demo A)
--   hekim@demo.test         → hekim          (Dr. Demo B)
--   yonetici@demo.test      → yönetici
--   resepsiyon@demo.test    → resepsiyonist
--   asistan@demo.test       → asistan (medya yükler; görüntüleri/sağlık ayrıntısını görmez)
--   ekran@demo.test         → Mesai Ekranı (resepsiyon tableti; yalnızca QR kod gösterir)
--   muhasebe@demo.test      → muhasebe (laboratuvar faturaları, giderler, kârlılık, raporlar)
--   platform@demo.test      → Yönetici Paneli (uygulamayı satan taraf; klinik açar/durdurur)
--   klinik2@demo.test       → ikinci demo kliniğin sahibi; klinik3@demo.test → durdurulmuş klinik
-- =============================================================================

do $$
declare
  v_password text := 'DemoSifre2026';  -- yalnızca yerel test şifresi
  v_users jsonb := '[
    {"id":"a0000000-0000-4000-8000-000000000001","email":"sahip.hekim@demo.test"},
    {"id":"a0000000-0000-4000-8000-000000000002","email":"hekim@demo.test"},
    {"id":"a0000000-0000-4000-8000-000000000003","email":"yonetici@demo.test"},
    {"id":"a0000000-0000-4000-8000-000000000004","email":"resepsiyon@demo.test"},
    {"id":"a0000000-0000-4000-8000-000000000005","email":"asistan@demo.test"},
    {"id":"a0000000-0000-4000-8000-000000000006","email":"ekran@demo.test"},
    {"id":"a0000000-0000-4000-8000-000000000007","email":"muhasebe@demo.test"},
    {"id":"a0000000-0000-4000-8000-000000000008","email":"platform@demo.test"},
    {"id":"a0000000-0000-4000-8000-000000000009","email":"klinik2@demo.test"},
    {"id":"a0000000-0000-4000-8000-000000000010","email":"klinik3@demo.test"}
  ]';
  u jsonb;
begin
  for u in select * from jsonb_array_elements(v_users) loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', (u->>'id')::uuid, 'authenticated', 'authenticated',
      u->>'email', extensions.crypt(v_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    );
    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values (
      u->>'id', (u->>'id')::uuid,
      jsonb_build_object('sub', u->>'id', 'email', u->>'email', 'email_verified', true),
      'email', now(), now()
    );
  end loop;
end;
$$;

-- Klinik ve koltuklar
insert into public.clinics (id, name) values
  ('c0000000-0000-4000-8000-000000000001', 'Örnek Diş Polikliniği');

insert into public.chairs (id, clinic_id, name) values
  ('d0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Koltuk 1'),
  ('d0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Koltuk 2'),
  ('d0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Koltuk 3');

-- Üyeler ve roller
insert into public.clinic_members (id, clinic_id, user_id, display_name) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Dr. Demo A'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'Dr. Demo B'),
  ('b0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'Demo Yönetici'),
  ('b0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000004', 'Demo Resepsiyon'),
  ('b0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000005', 'Demo Asistan'),
  ('b0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000006', 'Resepsiyon tableti'),
  ('b0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000007', 'Demo Muhasebe');

insert into public.member_roles (member_id, clinic_id, role, granted_by) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'sahip',         null),
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'hekim',         null),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'hekim',         null),
  ('b0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'yonetici',      null),
  ('b0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'resepsiyonist', null),
  ('b0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'asistan',       null),
  ('b0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001', 'ekran',         null),
  ('b0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000001', 'muhasebe',      null);

-- Hastalar (uygulamadaki demo hastalarla aynı)
insert into public.patients (id, clinic_id, first_name, last_name, phone, email, birth_date, gender, admin_note, created_at) values
  ('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Demo',  'Hasta 1',     '0500 000 00 01', 'demo1@ornek.test', '1988-04-12', 'kadin',        null,                         '2025-02-03 10:00+03'),
  ('e0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Demo',  'Hasta 2',     '0500 000 00 02', null,               '1975-09-30', 'erkek',        null,                         '2024-11-18 14:20+03'),
  ('e0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Demo',  'Hasta 3',     '0500 000 00 03', null,               '2001-01-22', 'kadin',        null,                         '2026-06-11 09:00+03'),
  ('e0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'Örnek', 'Kişi',        '0500 000 00 04', null,               '1962-07-05', 'erkek',        null,                         '2023-03-27 16:45+03'),
  ('e0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'Test',  'Çocuk',       '0500 000 00 05', null,               '2016-12-01', 'belirtilmedi', 'Veli ile birlikte geliyor.', '2026-01-09 11:30+03'),
  ('e0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001', 'Şule',  'Örnekoğlu',   '0500 000 00 06', null,               '1993-03-17', 'kadin',        null,                         '2025-09-14 13:00+03');

-- Sağlık ayrıntıları (klinik ekip görür; muhasebe görmez). Alerji işareti tetikleyiciyle güncellenir.
insert into public.patient_medical (patient_id, clinic_id, allergies, conditions) values
  ('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', '{Penisilin}', '{}'),
  ('e0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', '{}', '{Hipertansiyon,"Kan sulandırıcı kullanıyor"}'),
  ('e0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', '{Lateks}', '{}'),
  ('e0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', '{}', '{"Diyabet (Tip 2)"}');

-- Klinik not (yalnızca hekim)
insert into public.patient_medical_notes (patient_id, clinic_id, note) values
  ('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Diş hekimi kaygısı var; işlemleri önceden anlatmak iyi geliyor.'),
  ('e0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'İmplant tedavisi planlanıyor.');

-- Tedavi geçmişi
insert into public.treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth, status) values
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', '2026-10-26', 'Kontrol muayenesi', null, 'tamamlandi'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', '2026-10-09', 'Diş taşı temizliği', null, 'tamamlandi'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', '2026-10-20', 'Kanal tedavisi (1. seans)', '36', 'devam'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', '2026-08-14', 'İmplant değerlendirmesi', '46', 'tamamlandi'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000002', '2026-07-01', 'Fissür örtücü', null, 'tamamlandi');

-- Randevular: içinde bulunulan haftaya göre üretilir (takvim boş görünmesin diye).
do $$
declare
  v_clinic uuid := 'c0000000-0000-4000-8000-000000000001';
  v_monday date := date_trunc('week', now() at time zone 'Europe/Istanbul')::date;
  r record;
  v_id uuid;
  v_start timestamptz;
  v_status public.appointment_status;
begin
  for r in
    select * from (values
      -- gün, saat, hasta, hekim üye, koltuk, dk, tür, işlem (yalnızca hekim görür), durum
      (-5, '10:00', 4, 1, 1, 45, 'muayene', 'İmplant değerlendirmesi',     null),
      (-3, '14:30', 6, 2, 2, 30, 'kontrol', 'Ortodonti kontrolü',          'gelmedi'),
      ( 0, '09:30', 1, 1, 1, 30, 'kontrol', 'Kontrol muayenesi',           'onaylandi'),
      ( 0, '10:15', 2, 2, 2, 45, 'tedavi',  'Diş taşı temizliği',          'onaylandi'),
      ( 0, '11:00', 3, 1, 1, 60, 'tedavi',  'Dolgu',                       null),
      ( 0, '14:00', 5, 2, 3, 30, 'kontrol', 'Fissür örtücü kontrolü',      'onaylandi'),
      ( 1, '09:00', 2, 2, 3, 15, 'muayene', 'Panoramik röntgen',           'onaylandi'),
      ( 1, '13:30', 4, 1, 1, 30, 'kontrol', 'İmplant kontrolü',            null),
      ( 2, '10:00', 6, 2, 2, 30, 'kontrol', 'Ortodonti kontrolü',          'onaylandi'),
      ( 2, '15:00', 3, 1, 1, 60, 'tedavi',  'Kanal tedavisi (3. seans)',   'onaylandi'),
      ( 3, '15:30', 1, 1, 2, 45, 'tedavi',  'Dolgu',                       null),
      ( 4, '11:30', 5, 2, 3, 30, 'kontrol', 'Kontrol muayenesi',           'onaylandi'),
      ( 5, '10:00', 4, 1, 1, 90, 'tedavi',  'İmplant cerrahisi',           'onaylandi'),
      ( 9, '09:30', 3, 1, 1, 45, 'tedavi',  'Kron ölçüsü',                 null),
      (10, '16:00', 2, 2, 2, 30, 'kontrol', 'Kontrol muayenesi',           null)
    ) as t(day_offset, start_time, patient_no, doctor_no, chair_no, minutes, visit, procedure, status)
  loop
    v_start := ((v_monday + r.day_offset) + r.start_time::time) at time zone 'Europe/Istanbul';
    v_status := case
      when r.status = 'gelmedi' then 'gelmedi'
      when v_start < now() then 'tamamlandi'
      else coalesce(r.status, 'bekliyor')
    end::public.appointment_status;

    insert into public.appointments (
      clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type, status
    ) values (
      v_clinic,
      ('e0000000-0000-4000-8000-00000000000' || r.patient_no)::uuid,
      ('b0000000-0000-4000-8000-00000000000' || r.doctor_no)::uuid,
      ('d0000000-0000-4000-8000-00000000000' || r.chair_no)::uuid,
      v_start,
      v_start + make_interval(mins => r.minutes),
      r.visit::public.visit_type,
      v_status
    ) returning id into v_id;

    insert into public.appointment_clinical (appointment_id, clinic_id, procedure)
    values (v_id, v_clinic, r.procedure);
  end loop;
end;
$$;

-- Görevler
insert into public.tasks (clinic_id, title, due_date, priority, done_at) values
  ('c0000000-0000-4000-8000-000000000001', 'Yarınki randevular için hatırlatma listesi hazırla', current_date,     'yuksek', null),
  ('c0000000-0000-4000-8000-000000000001', 'Sterilizasyon cihazı haftalık kontrolü',             current_date,     'yuksek', null),
  ('c0000000-0000-4000-8000-000000000001', 'Sarf malzeme siparişini gözden geçir',               current_date + 1, 'normal', null),
  ('c0000000-0000-4000-8000-000000000001', 'Laboratuvara ölçü gönderimi',                         current_date + 3, 'normal', now());

-- Fiyat listesi (SAHTE tutarlar, kuruş cinsinden: 150000 = 1.500,00 TL)
insert into public.price_list_items (id, clinic_id, name, amount, updated_by) values
  ('f0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Kontrol muayenesi',  50000, null),
  ('f0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Diş taşı temizliği', 150000, null),
  ('f0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Dolgu',              250000, null),
  ('f0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'Kanal tedavisi',     600000, null),
  ('f0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'Diş çekimi',         200000, null),
  ('f0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001', 'Panoramik röntgen',   75000, null),
  ('f0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000001', 'İmplant',           2500000, null),
  ('f0000000-0000-4000-8000-000000000008', 'c0000000-0000-4000-8000-000000000001', 'Kron (zirkonyum)',   900000, null);

-- Örnek borç ve tahsilatlar (SAHTE)
insert into public.patient_charges (clinic_id, patient_id, price_item_id, description, tooth, amount, adjust_note, created_by) values
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000004', 'Kanal tedavisi', '36', 600000, null, null),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000008', 'Kron (zirkonyum)', '36', 800000, 'Kanal tedavisiyle birlikte indirim', null),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002', 'Diş taşı temizliği', null, 150000, null, null);

insert into public.patient_payments (clinic_id, patient_id, amount, method, paid_on, note, received_by) values
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 300000, 'kredi_karti', current_date - 20, 'Kanal 1. seans', null),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 300000, 'nakit',       current_date - 3,  null, null),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 150000, 'havale',      current_date - 30, null, null);

-- Stok (SAHTE malzemeler). Hareketler sistem kaydı olarak girilir (created_by boş).
-- Eldiven ve maske tek tek sayılmaz: temel birimleri KUTU (kullanım = bir kutu açıldı).
insert into public.stock_items (id, clinic_id, name, category, unit, pack_name, pack_size, min_level, track_lots, supplier, updated_by) values
  ('50000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Muayene eldiveni (M)', 'sarf',          'kutu',    null,     1,   3, false, 'Demo Medikal', null),
  ('50000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Cerrahi maske',        'sarf',          'kutu',    null,     1,   2, false, 'Demo Medikal', null),
  ('50000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Artikain anestezik',   'anestezik',     'karpül', 'kutu',   50,  40, true,  'Demo Ecza',    null),
  ('50000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'Kompozit A2',          'dolgu',         'şırınga', null,     1,   5, true,  'Demo Dental',  null),
  ('50000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'İmplant 4.0×10 mm',    'implant',       'adet',    null,     1,   3, true,  'Demo İmplant', null),
  ('50000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001', 'Sterilizasyon poşeti', 'sterilizasyon', 'adet',   'paket', 200, 300, false, 'Demo Medikal', null),
  ('50000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000001', 'Elmas frez (yuvarlak)','frez_alet',     'adet',    null,     1,  10, false, 'Demo Dental',  null);

-- Bu hareketler seed sırasında tetikleyiciden geçer (oturum yok → created_by boş kalır)
insert into public.stock_movements (clinic_id, item_id, kind, quantity, lot_no, expiry_date, note) values
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'giris',      5, null, null, 'Açılış stoğu'),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'kullanim',  -3, null, null, null),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', 'giris',      5, null, null, 'Açılış stoğu'),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003', 'giris',    100, 'ART-2401', current_date + 20,  'Açılış stoğu'),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003', 'giris',    100, 'ART-2409', current_date + 400, 'Açılış stoğu'),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003', 'kullanim', -64, 'ART-2401', null, null),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000004', 'giris',      8, 'KMP-77', current_date + 180, 'Açılış stoğu'),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000004', 'kullanim',  -5, 'KMP-77', null, null),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000005', 'giris',      6, 'IMP-A10', current_date + 900, 'Açılış stoğu'),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000006', 'giris',    600, null, null, 'Açılış stoğu'),
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000007', 'giris',     25, null, null, 'Açılış stoğu');

-- Planlanan tedaviler (seans kapatma ve diş şeması örneği için)
insert into public.treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth, status) values
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', current_date, 'Dolgu',              '37', 'planlandi'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', current_date + 9, 'Kron (zirkonyum)', '36', 'planlandi'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', current_date + 5, 'İmplant cerrahisi', '46', 'planlandi');

-- Hasta notları (SAHTE). Seed'de oturum olmadığı için yazan kişi ve zaman burada verilir.
insert into public.patient_notes (clinic_id, patient_id, kind, body, teeth, important, hidden, template, data, author_member_id, created_at) values
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'klinik',
   E'Şikâyet: Sol alt bölgede sıcak-soğuk hassasiyeti.\nBulgu: 36 derin çürük, perküsyon (+).\nDeğerlendirme: Geri dönüşümsüz pulpitis.\nPlan/Yapılan: Kanal tedavisine başlandı, geçici dolgu yapıldı.',
   '{36}', true, false, 'muayene', null, 'b0000000-0000-4000-8000-000000000001', now() - interval '21 days'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'klinik',
   E'36 kanal 2. seans: kanallar genişletildi, kalsiyum hidroksit konuldu. Hassasiyet azaldı.',
   '{36}', false, false, 'kanal', null, 'b0000000-0000-4000-8000-000000000001', now() - interval '7 days'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'randevu',
   'Teyit için arandı; işten çıkışta gelebileceğini söyledi, öğleden sonra saatlerini tercih ediyor.',
   '{}', false, false, 'randevu_teyit', null, 'b0000000-0000-4000-8000-000000000004', now() - interval '2 days'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'odeme',
   'Kalan tutarı kron seansında ödeyeceğini belirtti.',
   '{}', false, false, 'borc_bilgi', null, 'b0000000-0000-4000-8000-000000000004', now() - interval '3 days'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'klinik',
   'Hasta tedavi sürecinde kaygılı; işlemler adım adım anlatılmalı.',
   '{}', false, true, null, null, 'b0000000-0000-4000-8000-000000000001', now() - interval '20 days'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 'klinik',
   E'İmplant değerlendirmesi: 46 bölgesinde yeterli kemik hacmi var. Panoramik röntgen incelendi.\nDiyabet kontrol altında; cerrahi öncesi kan şekeri değeri istenecek.',
   '{46}', true, false, 'muayene', null, 'b0000000-0000-4000-8000-000000000001', now() - interval '5 days'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 'klinik',
   'Cerrahi öncesi panoramik ve periapikal çekildi, hekime iletildi.',
   '{46}', false, false, null, null, 'b0000000-0000-4000-8000-000000000005', now() - interval '5 days' + interval '20 minutes'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'randevu',
   'Hatırlatma için SMS yerine telefonla aranmayı tercih ediyor.',
   '{}', false, false, null, null, 'b0000000-0000-4000-8000-000000000004', now() - interval '40 days'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'klinik',
   'Diş taşı temizliği yapıldı. Kan sulandırıcı kullandığı için kanama kontrolü yapıldı, sorun olmadı.',
   '{}', false, false, null, null, 'b0000000-0000-4000-8000-000000000002', now() - interval '31 days');

-- Ek not örneği (kilitli nota sonradan ekleme)
insert into public.patient_notes (clinic_id, patient_id, kind, body, parent_id, author_member_id, created_at)
select n.clinic_id, n.patient_id, n.kind, 'Ek: Tomografi gerekmedi; periapikal röntgen yeterli bulundu.', n.id,
       'b0000000-0000-4000-8000-000000000001', now() - interval '19 days'
from public.patient_notes n
where n.patient_id = 'e0000000-0000-4000-8000-000000000003' and n.template = 'muayene';

-- Favori cümleler (Dr. Demo A)
insert into public.note_phrases (clinic_id, member_id, text) values
  ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'Hasta bilgilendirildi, onam alındı.'),
  ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'İşlem sonrası öneriler sözlü ve yazılı verildi.'),
  ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'Lokal anestezi altında çalışıldı, komplikasyon gelişmedi.');

-- Aktivite akışı için "kim yaptı" bilgileri (SAHTE). Seed oturumsuz çalıştığı için elle verilir.
update public.patients set created_by = 'a0000000-0000-4000-8000-000000000004';
update public.appointments
   set created_by = 'a0000000-0000-4000-8000-000000000004',
       created_at = least(created_at, starts_at - interval '3 days');
update public.treatments t
   set created_by = m.user_id,
       created_at = least(t.created_at, (t.performed_on - 7) + time '10:00'),
       completed_by = case when t.status = 'tamamlandi' then m.user_id end
  from public.clinic_members m
 where m.id = t.doctor_member_id;
update public.patient_payments
   set received_by = 'a0000000-0000-4000-8000-000000000004',
       created_at = paid_on + time '11:30';
update public.patient_charges
   set created_by = 'a0000000-0000-4000-8000-000000000004',
       created_at = now() - interval '20 days';
update public.tasks set created_by = 'a0000000-0000-4000-8000-000000000003',
                        created_at = now() - interval '1 day';
update public.stock_movements
   set created_at = case when kind = 'giris' then now() - interval '14 days' else now() - interval '4 days' end,
       created_by = case when kind = 'giris' then 'a0000000-0000-4000-8000-000000000003'::uuid
                         else 'a0000000-0000-4000-8000-000000000005'::uuid end;

-- Mesai (SAHTE): resepsiyon tableti ve son iş günlerinin giriş/çıkışları
insert into public.kiosk_devices (member_id, clinic_id, name, paired_by, last_seen_at) values
  ('b0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001', 'Resepsiyon tableti',
   'a0000000-0000-4000-8000-000000000001', now());

do $$
declare
  d date;
  m record;
  v_in timestamptz;
begin
  for d in select g::date from generate_series(current_date - 13, current_date - 1, interval '1 day') g
           where extract(isodow from g) between 1 and 6 loop
    for m in select * from (values
      ('b0000000-0000-4000-8000-000000000001'::uuid, '08:45'::time, '18:10'::time),
      ('b0000000-0000-4000-8000-000000000002'::uuid, '09:05'::time, '18:00'::time),
      ('b0000000-0000-4000-8000-000000000004'::uuid, '08:30'::time, '17:45'::time),
      ('b0000000-0000-4000-8000-000000000005'::uuid, '08:50'::time, '18:20'::time)
    ) as t(member_id, t_in, t_out) loop
      -- Günden güne birkaç dakikalık fark
      v_in := ((d + m.t_in) at time zone 'Europe/Istanbul') + make_interval(mins => (extract(day from d)::int * 7) % 23 - 8);
      insert into public.attendance (clinic_id, member_id, check_in, check_out, in_source, out_source)
      values ('c0000000-0000-4000-8000-000000000001', m.member_id, v_in,
              ((d + m.t_out) at time zone 'Europe/Istanbul') + make_interval(mins => (extract(day from d)::int * 5) % 31 - 10),
              'qr', 'qr');
    end loop;
  end loop;
  -- Dün çıkışı okutulmamış bir kayıt (yönetici "Çıkış eksik" olarak görür)
  update public.attendance set check_out = null, out_source = null
   where member_id = 'b0000000-0000-4000-8000-000000000005'
     and check_in = (select max(check_in) from public.attendance where member_id = 'b0000000-0000-4000-8000-000000000005');
  -- Bugün içeride olanlar (yalnızca mesai saati başladıysa)
  if now() < (current_date + time '08:40') at time zone 'Europe/Istanbul' then
    return;
  end if;
  insert into public.attendance (clinic_id, member_id, check_in, in_source) values
    ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000004', least(now() - interval '1 hour', (current_date + time '08:34') at time zone 'Europe/Istanbul'), 'qr'),
    ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', least(now() - interval '50 minutes', (current_date + time '08:51') at time zone 'Europe/Istanbul'), 'qr');
end;
$$;

-- Raporlar için (SAHTE): prim oranları, tedaviye bağlı ücretler, bu ay tamamlanan tedaviler
insert into public.doctor_commissions (member_id, clinic_id, rate) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 30),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 25);

-- Mevcut diş taşı ücretini tedavisine bağla
update public.patient_charges c set treatment_id = t.id
  from public.treatments t
 where t.patient_id = c.patient_id and t.procedure = c.description and c.description = 'Diş taşı temizliği';

do $$
declare
  v_t uuid;
  r record;
begin
  for r in select * from (values
    -- hasta, hekim, gün farkı, işlem, diş, tutar (kuruş), fiyat kalemi
    ('e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 25, 'Kontrol muayenesi', null,  50000, 'f0000000-0000-4000-8000-000000000001'),
    ('e0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002',  6, 'Dolgu',             '46', 250000, 'f0000000-0000-4000-8000-000000000003'),
    ('e0000000-0000-4000-8000-000000000006', 'b0000000-0000-4000-8000-000000000001',  3, 'Diş çekimi',        '38', 150000, null),
    ('e0000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000002',  2, 'Dolgu',             '75', 250000, 'f0000000-0000-4000-8000-000000000003')
  ) as t(patient_id, doctor_id, days_ago, procedure, tooth, amount, price_item)
  loop
    insert into public.treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth, status)
    values ('c0000000-0000-4000-8000-000000000001', r.patient_id::uuid, r.doctor_id::uuid,
            current_date - r.days_ago, r.procedure, r.tooth, 'tamamlandi')
    returning id into v_t;
    insert into public.patient_charges (clinic_id, patient_id, price_item_id, treatment_id, description, tooth, amount, created_by)
    values ('c0000000-0000-4000-8000-000000000001', r.patient_id::uuid, r.price_item::uuid, v_t,
            r.procedure, r.tooth, r.amount, 'a0000000-0000-4000-8000-000000000004');
  end loop;
end;
$$;

insert into public.patient_payments (clinic_id, patient_id, amount, method, paid_on, received_by) values
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000006', 150000, 'nakit',       current_date - 3, 'a0000000-0000-4000-8000-000000000004'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 100000, 'kredi_karti', current_date - 6, 'a0000000-0000-4000-8000-000000000004'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',  50000, 'havale',      current_date - 1, 'a0000000-0000-4000-8000-000000000004');

-- Görev sistemi (SAHTE): rutinler açık, son 14 günün kontrol kayıtları, örnek görevler
do $$
declare
  v_clinic uuid := 'c0000000-0000-4000-8000-000000000001';
  v_as uuid := 'b0000000-0000-4000-8000-000000000005';
  r record; d date;
begin
  update public.check_routines set active = true
   where clinic_id = v_clinic and title <> 'Son kullanma tarihi kontrolü';
  for r in select cr.*, c.working_days from public.check_routines cr join public.clinics c on c.id = cr.clinic_id
            where cr.clinic_id = v_clinic and cr.active loop
    for d in select g::date from generate_series((now() at time zone 'Europe/Istanbul')::date - 30, (now() at time zone 'Europe/Istanbul')::date - 1, interval '1 day') g loop
      continue when not private.routine_due(r.freq, r.weekday, r.monthday, d, r.working_days);
      continue when r.title = 'Su hattı dezenfeksiyonu' and d >= (now() at time zone 'Europe/Istanbul')::date - 6;
      continue when r.title = 'Kompresörün suyunu boşalt' and d = (now() at time zone 'Europe/Istanbul')::date - 5;
      insert into public.check_logs (clinic_id, routine_id, day, result, lot, done_by, done_at)
      values (v_clinic, r.id, d,
              case when not r.needs_result then 'yapildi'
                   when r.title like 'Otoklav günlük%' and d = (now() at time zone 'Europe/Istanbul')::date - 10 then 'kaldi'
                   else 'gecti' end,
              case when r.needs_result then '24-1' || extract(day from d)::text end,
              v_as, d + time '08:30');
    end loop;
  end loop;

  perform set_config('dentumi.system_task', 'on', true);
  insert into public.tasks (clinic_id, title, due_date, priority, assignee_member_id, assigned_by, patient_id, note, source, created_at)
  values
    (v_clinic, 'Kron ölçüsünü laboratuvara gönder', current_date - 1, 'yuksek', v_as, 'b0000000-0000-4000-8000-000000000002',
     'e0000000-0000-4000-8000-000000000001', 'Zirkonyum kron, renk A2', 'elle', now() - interval '1 day'),
    (v_clinic, 'Yarınki implant için seti hazırla', current_date, 'normal', v_as, 'b0000000-0000-4000-8000-000000000002',
     'e0000000-0000-4000-8000-000000000002', null, 'elle', now() - interval '3 hours'),
    (v_clinic, '2 hafta sonra kontrol randevusu ver', current_date + 1, 'normal', 'b0000000-0000-4000-8000-000000000004',
     'b0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002', null, 'elle', now() - interval '20 hours'),
    (v_clinic, 'Aylık laboratuvar faturalarını kontrol et', current_date + 3, 'normal', 'b0000000-0000-4000-8000-000000000003',
     'b0000000-0000-4000-8000-000000000003', null, null, 'elle', now() - interval '2 days');
  perform set_config('dentumi.system_task', 'off', true);
end;
$$;

-- Görev sistemi (SAHTE): aranacaklar listesi için örnekler
do $$
declare
  v_clinic uuid := 'c0000000-0000-4000-8000-000000000001';
  v_tz text;
  v_t uuid;
begin
  if not exists (select 1 from public.clinics where id = v_clinic) then return; end if;
  select timezone into v_tz from public.clinics where id = v_clinic;
  -- Dün randevuya gelmeyen hasta
  begin
    insert into public.appointments (clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type, status)
    select v_clinic, 'e0000000-0000-4000-8000-000000000006', 'b0000000-0000-4000-8000-000000000001',
           (select id from public.chairs where clinic_id = v_clinic order by name desc limit 1),
           ((current_date - 1) + time '08:00') at time zone v_tz, ((current_date - 1) + time '08:30') at time zone v_tz,
           'kontrol', 'gelmedi';
  exception when others then raise notice 'gelmedi örneği atlandı: %', sqlerrm;
  end;
  -- Dün diş çekimi yapılan hasta (ertesi gün araması)
  begin
    insert into public.treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth, status)
    values (v_clinic, 'e0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000002',
            current_date - 1, 'Diş çekimi', '48', 'tamamlandi')
    returning id into v_t;
    update public.treatments set completed_at = ((current_date - 1) + time '15:10') at time zone v_tz where id = v_t;
  exception when others then raise notice 'çekim örneği atlandı: %', sqlerrm;
  end;
  -- Vadesi geçmiş taksit
  update public.payment_installments set due_date = current_date - 12
   where id = (select s.id from public.installment_status s
                where s.clinic_id = v_clinic and s.status in ('bekliyor', 'kismi') order by s.due_date limit 1);
end;
$$;

-- Hasta belgeleri (SAHTE görseller supabase/seed/belgeler altında; config.toml ile yüklenir)
insert into public.patient_documents (id, clinic_id, patient_id, kind, title, signed_on, paths, uploaded_by, uploaded_at) values
  ('dd000000-0000-4000-8000-0000000000d1', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
   'kvkk', null, '2025-02-03',
   array['c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000001/kvkk/dd000000-0000-4000-8000-0000000000d1/1.jpg'],
   'b0000000-0000-4000-8000-000000000004', '2025-02-03 10:05+03'),
  ('dd000000-0000-4000-8000-0000000000d2', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
   'anamnez', null, '2025-02-03',
   array['c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000001/anamnez/dd000000-0000-4000-8000-0000000000d2/1.jpg'],
   'b0000000-0000-4000-8000-000000000004', '2025-02-03 10:06+03'),
  ('dd000000-0000-4000-8000-0000000000d3', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003',
   'tedavi_onam', 'İmplant onamı', '2026-11-20',
   array['c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000003/tedavi_onam/dd000000-0000-4000-8000-0000000000d3/1.jpg'],
   'b0000000-0000-4000-8000-000000000005', '2026-11-20 11:40+03');

-- Anamnez son yazılı form tarihleri (SAHTE): güncel, süresi dolmuş ve hiç formu olmayan örnekler
update public.patient_medical set last_form_at = '2025-02-03' where patient_id = 'e0000000-0000-4000-8000-000000000001';
update public.patient_medical set last_form_at = current_date - 175 where patient_id = 'e0000000-0000-4000-8000-000000000002';
update public.patient_medical set last_form_at = current_date - 12 where patient_id = 'e0000000-0000-4000-8000-000000000003';

-- Hekim çalışma planları (SAHTE): Dr. Demo A tam hafta + cumartesi sabah, Dr. Demo B haftanın bir kısmı
insert into public.doctor_plans (member_id, clinic_id, default_chair_id, break_start, break_end) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', '12:30', '13:30'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002', '12:30', '13:30');
insert into public.doctor_hours (member_id, clinic_id, weekday, starts, ends) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 1, '09:00', '18:00'),
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 2, '09:00', '18:00'),
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 3, '09:00', '18:00'),
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 4, '09:00', '18:00'),
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 5, '09:00', '18:00'),
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 6, '09:00', '14:00'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 1, '09:00', '18:00'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 2, '09:00', '18:00'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 3, '09:00', '18:00'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 4, '13:00', '18:00'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 5, '09:00', '15:00');

-- Ekip profilleri (sahte demo verisi). Cep ve doğum günü yalnızca paylaşmayı seçenlerde rehberde görünür.
insert into public.member_profiles (member_id, clinic_id, title, work_phone, mobile_phone, mobile_shared,
                                    emergency_contact, started_on, birthday_day, birthday_month, birthday_shared,
                                    birth_date, leave_tracked, leave_opening_used) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Uzm. Dt. · İmplantoloji', 'Dahili 110', '0500 000 00 11', false, null, '2019-03-01', null, null, false, '1980-10-10', false, 0),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Dt. · Endodonti', 'Dahili 111', '0500 000 00 12', true, 'Demo Yakın · 0500 000 00 91', '2023-09-01', 18, 12, true, '1996-12-18', true, 20),
  ('b0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Klinik müdürü', 'Dahili 100', '0500 000 00 13', false, null, '2021-01-04', 4, 4, true, '1985-04-04', true, 40),
  ('b0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'Hasta karşılama', 'Dahili 101', '0500 000 00 14', false, null, '2024-06-03', null, null, false, '2001-09-02', true, 10),
  ('b0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'Baş asistan', 'Dahili 120', '0500 000 00 15', true, 'Demo Aile · 0500 000 00 92', '2022-02-01', 2, 12, true, '1993-12-02', true, 40),
  ('b0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000001', 'Ön muhasebe · Salı ve Perşembe', 'Dahili 130', '0500 000 00 16', false, null, '2025-05-05', null, null, false, '1974-03-08', true, 0);

-- Demo izinler: geçmiş yıllık izinler, yarım gün, bekleyen talepler.
-- Hekimlere izin konmaz: testler yakın günlere randevu verir.
insert into public.staff_leaves (clinic_id, member_id, first_day, last_day, starts, ends, half, reason,
                                 note, status, requested_by, decided_by, decided_at, day_count)
select 'c0000000-0000-4000-8000-000000000001', v.member::uuid, v.f::date, v.l::date, v.s::time, v.e::time,
       v.half, v.reason, v.note, v.status::public.leave_status, v.member::uuid,
       case when v.status <> 'bekliyor' then 'b0000000-0000-4000-8000-000000000003'::uuid end,
       case when v.status <> 'bekliyor' then v.f::date - 7 + time '10:00' end,
       case when v.s is not null and v.half is null then 0
            else private.leave_day_count('c0000000-0000-4000-8000-000000000001', v.f::date, v.l::date, v.half is not null) end
  from (values
    ('b0000000-0000-4000-8000-000000000005', '2026-08-10', '2026-08-14', null, null, null, 'yillik', 'Yaz tatili', 'onaylandi'),
    ('b0000000-0000-4000-8000-000000000005', '2026-11-20', '2026-11-20', '13:30', '18:00', 'ogle', 'yillik', null, 'onaylandi'),
    ('b0000000-0000-4000-8000-000000000005', '2026-12-17', '2026-12-17', '09:00', '13:30', 'sabah', 'yillik', null, 'bekliyor'),
    ('b0000000-0000-4000-8000-000000000003', '2026-07-13', '2026-07-24', null, null, null, 'yillik', null, 'onaylandi'),
    ('b0000000-0000-4000-8000-000000000004', '2026-12-28', '2026-12-31', null, null, null, 'yillik', 'Yılbaşı', 'bekliyor'),
    ('b0000000-0000-4000-8000-000000000007', '2026-10-06', '2026-10-06', null, null, null, 'mazeret', null, 'onaylandi')
  ) v(member, f, l, s, e, half, reason, note, status);

-- Demo laboratuvar işleri (sahte): gecikmiş, provada, takılacak, laboratuvarda ve takılmış örnekler.
-- Tarihler bugüne göre verilir; resepsiyon kaydetmiş gibi görünür.
insert into public.labs (clinic_id, name) values
  ('c0000000-0000-4000-8000-000000000001', 'Örnek Dental Lab'),
  ('c0000000-0000-4000-8000-000000000001', 'Demo Diş Laboratuvarı')
on conflict (clinic_id, name) do nothing;

with v(id, patient, lab, doctor, work, tooth, shade, status, sent, due, note) as (values
  ('f1000000-0000-4000-8000-000000000001'::uuid, 'e0000000-0000-4000-8000-000000000003'::uuid, 'Örnek Dental Lab',
   'b0000000-0000-4000-8000-000000000001'::uuid, 'Zirkonyum kron', '36', 'A2', 'labda', -9, -2, 'Ölçü ve kapanış kaydı gönderildi'),
  ('f1000000-0000-4000-8000-000000000002'::uuid, 'e0000000-0000-4000-8000-000000000001'::uuid, 'Demo Diş Laboratuvarı',
   'b0000000-0000-4000-8000-000000000002'::uuid, 'Köprü', '14-16', 'A3', 'provada', -6, -1, null),
  ('f1000000-0000-4000-8000-000000000003'::uuid, 'e0000000-0000-4000-8000-000000000002'::uuid, 'Örnek Dental Lab',
   'b0000000-0000-4000-8000-000000000001'::uuid, 'İmplant üstü kron', '46', 'B1', 'hazir', -10, -1, null),
  ('f1000000-0000-4000-8000-000000000004'::uuid, 'e0000000-0000-4000-8000-000000000006'::uuid, 'Demo Diş Laboratuvarı',
   'b0000000-0000-4000-8000-000000000002'::uuid, 'Gece plağı', null, null, 'labda', -2, 4, null),
  ('f1000000-0000-4000-8000-000000000005'::uuid, 'e0000000-0000-4000-8000-000000000001'::uuid, 'Örnek Dental Lab',
   'b0000000-0000-4000-8000-000000000001'::uuid, 'E-max kron', '21', 'A1', 'takildi', -30, -20, null)
)
insert into public.lab_jobs (id, clinic_id, patient_id, lab_id, doctor_member_id, work, tooth, shade, status,
                             sent_on, due_on, note, created_by)
select v.id, 'c0000000-0000-4000-8000-000000000001', v.patient,
       (select l.id from public.labs l where l.clinic_id = 'c0000000-0000-4000-8000-000000000001' and l.name = v.lab),
       v.doctor, v.work, v.tooth, v.shade, v.status, current_date + v.sent, current_date + v.due, v.note,
       'b0000000-0000-4000-8000-000000000004'
  from v
on conflict (id) do nothing;

-- Geçmiş: gönderim + (varsa) ara adımlar
insert into public.lab_job_events (clinic_id, job_id, status, due_on, note, by_member, at)
select 'c0000000-0000-4000-8000-000000000001', e.job, e.status, e.due, e.note,
       'b0000000-0000-4000-8000-000000000004', current_date + e.day + time '10:00'
  from (values
    ('f1000000-0000-4000-8000-000000000001'::uuid, 'labda', current_date - 2, 'Ölçü ve kapanış kaydı gönderildi', -9),
    ('f1000000-0000-4000-8000-000000000002'::uuid, 'labda', current_date - 1, null, -6),
    ('f1000000-0000-4000-8000-000000000002'::uuid, 'provada', null, 'Prova yarın hastada denenecek', -1),
    ('f1000000-0000-4000-8000-000000000003'::uuid, 'labda', current_date - 3, null, -10),
    ('f1000000-0000-4000-8000-000000000003'::uuid, 'provada', null, null, -5),
    ('f1000000-0000-4000-8000-000000000003'::uuid, 'labda', current_date - 1, 'Renk bir ton açılacak', -4),
    ('f1000000-0000-4000-8000-000000000003'::uuid, 'hazir', null, null, -1),
    ('f1000000-0000-4000-8000-000000000004'::uuid, 'labda', current_date + 4, null, -2),
    ('f1000000-0000-4000-8000-000000000005'::uuid, 'labda', current_date - 20, null, -30),
    ('f1000000-0000-4000-8000-000000000005'::uuid, 'hazir', null, null, -21),
    ('f1000000-0000-4000-8000-000000000005'::uuid, 'takildi', null, null, -19)
  ) e(job, status, due, note, day)
 where not exists (select 1 from public.lab_job_events x where x.job_id = e.job);

-- Yönetici paneli (sahte): platform yöneticisi ve iki örnek klinik daha (biri durdurulmuş)
insert into private.platform_admins (user_id) values ('a0000000-0000-4000-8000-000000000008')
on conflict do nothing;

insert into public.clinics (id, name, created_at, suspended_at, suspended_note) values
  ('c0000000-0000-4000-8000-000000000002', 'Demo Diş Kliniği 2', now() - interval '20 days', null, null),
  ('c0000000-0000-4000-8000-000000000003', 'Demo Diş Kliniği 3', now() - interval '60 days',
   now() - interval '3 days', 'Demo: ödeme gecikti')
on conflict do nothing;

insert into public.chairs (clinic_id, name) values
  ('c0000000-0000-4000-8000-000000000002', 'Koltuk 1'),
  ('c0000000-0000-4000-8000-000000000002', 'Koltuk 2'),
  ('c0000000-0000-4000-8000-000000000003', 'Koltuk 1');

insert into public.clinic_members (id, clinic_id, user_id, display_name) values
  ('b0000000-0000-4000-8000-000000000020', 'c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000009', 'Dr. Demo C'),
  ('b0000000-0000-4000-8000-000000000030', 'c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000010', 'Dr. Demo D')
on conflict do nothing;

insert into public.member_roles (member_id, clinic_id, role, granted_by) values
  ('b0000000-0000-4000-8000-000000000020', 'c0000000-0000-4000-8000-000000000002', 'sahip', null),
  ('b0000000-0000-4000-8000-000000000020', 'c0000000-0000-4000-8000-000000000002', 'hekim', null),
  ('b0000000-0000-4000-8000-000000000030', 'c0000000-0000-4000-8000-000000000003', 'sahip', null),
  ('b0000000-0000-4000-8000-000000000030', 'c0000000-0000-4000-8000-000000000003', 'hekim', null)
on conflict do nothing;

-- Paketler (sahte): klinik 1 Profesyonel ve aktif, klinik 2 denemede (2 gün kaldı),
-- klinik 3 Başlangıç (ödemesi gecikip durdurulmuş). Klinik 2'den bir yükseltme talebi.
insert into public.clinic_subscriptions (clinic_id, plan_code, status, period, doctor_seats,
                                         trial_ends_at, paid_until, agreed_price,
                                         agreed_extra_doctor, note)
values
  ('c0000000-0000-4000-8000-000000000001', 'profesyonel', 'aktif', 'aylik', 3, null,
   current_date + 17, 2950, 750, 'Yıllığa geçmek istiyor, ay sonunda ara.'),
  ('c0000000-0000-4000-8000-000000000002', 'baslangic', 'deneme', 'aylik', 1,
   now() + interval '2 days', null, 1250, null, null),
  ('c0000000-0000-4000-8000-000000000003', 'baslangic', 'aktif', 'aylik', 1, null,
   current_date - 12, 1250, null, 'Havale bekleniyor.')
on conflict (clinic_id) do update
  set plan_code = excluded.plan_code, status = excluded.status, period = excluded.period,
      doctor_seats = excluded.doctor_seats, trial_ends_at = excluded.trial_ends_at,
      paid_until = excluded.paid_until, agreed_price = excluded.agreed_price,
      agreed_extra_doctor = excluded.agreed_extra_doctor, note = excluded.note;

insert into private.subscription_payments (clinic_id, amount, period, covers_from, covers_to, note)
select 'c0000000-0000-4000-8000-000000000001', 2950, 'aylik', current_date - 13, current_date + 17,
       'Havale (demo)'
 where not exists (select 1 from private.subscription_payments
                    where clinic_id = 'c0000000-0000-4000-8000-000000000001');

insert into public.upgrade_requests (clinic_id, member_id, kind, message)
select 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000020', 'paket',
       'İkinci hekim başlıyor, Profesyonel pakete geçmek istiyoruz.'
 where not exists (select 1 from public.upgrade_requests
                    where clinic_id = 'c0000000-0000-4000-8000-000000000002');

-- Borç kaydı olan demo tedavilerinin ücreti (20261124090000_tedavi_planlari'ndaki aktarımın
-- aynısı; temiz kurulumda seed migration'lardan sonra çalıştığı için burada da yapılır)
update public.treatments t
   set amount = c.total,
       price_item_id = coalesce(t.price_item_id, c.item)
  from (select treatment_id,
               sum(amount)::integer as total,
               case when count(*) = 1 then min(price_item_id::text)::uuid end as item
          from public.patient_charges
         where treatment_id is not null and cancelled_at is null
         group by treatment_id) c
 where c.treatment_id = t.id and t.amount is null;

-- Anlaşmalı kurumlar ve TDB eşleştirmeleri (SAHTE kurum adları)
update public.price_list_items set tdb_code = m.code
  from (values ('f0000000-0000-4000-8000-000000000001'::uuid, '1-3'),
               ('f0000000-0000-4000-8000-000000000002'::uuid, '6-1'),
               ('f0000000-0000-4000-8000-000000000003'::uuid, '2-4'),
               ('f0000000-0000-4000-8000-000000000004'::uuid, '2-27'),
               ('f0000000-0000-4000-8000-000000000005'::uuid, '5-1'),
               ('f0000000-0000-4000-8000-000000000006'::uuid, '1-18'),
               ('f0000000-0000-4000-8000-000000000007'::uuid, '5-34'),
               ('f0000000-0000-4000-8000-000000000008'::uuid, '4-51')) as m(id, code)
 where price_list_items.id = m.id;

insert into public.institutions (id, clinic_id, name, base, discount_pct, round_to, ends_on, note, created_by) values
  ('9a000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Örnek Sigorta',           'tdb',    15, 1000, '2026-12-31', 'Provizyon telefonla alınır.', null),
  ('9a000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Demo Kurum Sağlık',       'tdb',     0,    0, null,         null, null),
  ('9a000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Örnek Vakıf Çalışanları', 'klinik', 10,  500, null,         null, null);

update public.patients set institution_id = '9a000000-0000-4000-8000-000000000001', policy_no = 'DEMO-0002', policy_ends_on = '2027-06-30'
 where id = 'e0000000-0000-4000-8000-000000000002';
update public.patients set institution_id = '9a000000-0000-4000-8000-000000000003'
 where id = 'e0000000-0000-4000-8000-000000000004';
