-- =============================================================================
-- Hasta belgeleri (pgTAP). a..2 hekim, a..3 yönetici, a..4 resepsiyon, a..5 asistan, a..7 muhasebe
-- Hasta e..4'ün KVKK onamı yok (demo).
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

set local role authenticated;

-- Resepsiyon KVKK formunu yükler
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select lives_ok($$insert into storage.objects (bucket_id, name) values
  ('belgeler', 'c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/kvkk/dd000000-0000-4000-8000-000000000001/1.jpg')$$,
  'Resepsiyon belge dosyası yükler');
select lives_ok($$select add_patient_document('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
  'dd000000-0000-4000-8000-000000000001', 'kvkk', current_date - 1, null, null,
  array['c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/kvkk/dd000000-0000-4000-8000-000000000001/1.jpg'])$$,
  'Resepsiyon KVKK belgesini kaydeder');
select ok((select kvkk_signed_at is not null from patients where id = 'e0000000-0000-4000-8000-000000000004'),
  'KVKK formu yüklenince onam imzalı sayılır');

-- Resepsiyon anamnez yükler ve (sağlık bilgisi yetkisiyle) görür
select lives_ok($$insert into storage.objects (bucket_id, name) values
  ('belgeler', 'c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/anamnez/dd000000-0000-4000-8000-000000000002/1.jpg')$$,
  'Resepsiyon anamnez formunu yükler');
select lives_ok($$select add_patient_document('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
  'dd000000-0000-4000-8000-000000000002', 'anamnez', current_date - 1, null, null,
  array['c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/anamnez/dd000000-0000-4000-8000-000000000002/1.jpg'])$$,
  'Anamnez kaydı oluşur');
select is((select count(*)::int from storage.objects where bucket_id = 'belgeler' and name like '%/anamnez/dd000000-0000-4000-8000-000000000002/%'),
  1, 'Resepsiyon (sağlık bilgisi yetkisiyle) anamnez dosyasını görür');
select is((select count(*)::int from patient_documents where id = 'dd000000-0000-4000-8000-000000000002'),
  1, 'Resepsiyon anamnezin yüklendiğini görür');

-- Başka belgenin dosyasıyla kayıt açılamaz
select throws_ok($$select add_patient_document('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
  'dd000000-0000-4000-8000-000000000003', 'diger', current_date, null, null,
  array['c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/kvkk/dd000000-0000-4000-8000-000000000001/1.jpg'])$$,
  '23514', null, 'Dosya yolu belgeye ait olmalı');

-- Hekim anamnezi görür
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*)::int from storage.objects where bucket_id = 'belgeler' and name like '%/anamnez/dd000000-0000-4000-8000-000000000002/%'),
  1, 'Hekim anamnez dosyasını görür');

-- Türe göre yetki: hekim hiçbir belge yüklemez; asistan anamnez yükler
select throws_ok($$insert into storage.objects (bucket_id, name) values
  ('belgeler', 'c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/kvkk/dd000000-0000-4000-8000-000000000011/1.jpg')$$,
  '42501', null, 'Hekim KVKK formu yükleyemez');
select throws_ok($$insert into storage.objects (bucket_id, name) values
  ('belgeler', 'c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/tedavi_onam/dd000000-0000-4000-8000-000000000012/1.jpg')$$,
  '42501', null, 'Hekim tedavi onam formu da yüklemez');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select lives_ok($$insert into storage.objects (bucket_id, name) values
  ('belgeler', 'c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/anamnez/dd000000-0000-4000-8000-000000000013/1.jpg')$$,
  'Asistan anamnez formu yükler');

-- Asistan ve muhasebe
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select throws_ok($$insert into storage.objects (bucket_id, name) values
  ('belgeler', 'c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/kvkk/dd000000-0000-4000-8000-000000000009/1.jpg')$$,
  '42501', null, 'Asistan KVKK formu yükleyemez');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select is((select count(*)::int from patient_documents), 0, 'Muhasebe hasta belgelerini göremez');

-- Geçersiz sayma: yalnızca yönetim
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok($$select void_patient_document('dd000000-0000-4000-8000-000000000001', 'yanlış hasta')$$,
  '42501', null, 'Resepsiyon belgeyi geçersiz sayamaz');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$select void_patient_document('dd000000-0000-4000-8000-000000000001', 'Yanlış hastaya yüklendi')$$,
  'Yönetici belgeyi gerekçeyle geçersiz sayar');

select * from finish();
rollback;
