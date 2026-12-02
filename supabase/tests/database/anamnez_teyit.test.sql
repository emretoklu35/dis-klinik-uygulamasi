-- =============================================================================
-- Anamnez teyidi (pgTAP). a..2 hekim, a..3 yönetici, a..4 resepsiyon, a..5 asistan, a..7 muhasebe
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

set local role authenticated;

-- Sözlü teyit
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select lives_ok($$select record_health_check('e0000000-0000-4000-8000-000000000002', null, false, 'geldi', null)$$,
  'Resepsiyon “değişiklik yok” teyidini kaydeder');
select is(
  (select record_health_check('e0000000-0000-4000-8000-000000000002',
     (select id from appointments where patient_id = 'e0000000-0000-4000-8000-000000000002' limit 1), false, 'geldi', null)),
  (select record_health_check('e0000000-0000-4000-8000-000000000002',
     (select id from appointments where patient_id = 'e0000000-0000-4000-8000-000000000002' limit 1), false, 'geldi', null)),
  'Aynı randevuda ikinci “değişiklik yok” yeni kayıt açmaz');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select throws_ok($$select record_health_check('e0000000-0000-4000-8000-000000000002', null, false, 'geldi', null)$$,
  '42501', null, 'Muhasebe teyit kaydedemez');
select is_empty('select * from health_checks', 'Muhasebe teyit kayıtlarını göremez');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select isnt_empty($$select * from health_checks where patient_id = 'e0000000-0000-4000-8000-000000000002'$$,
  'Asistan teyit kayıtlarını görür');

-- Anamnez formu yüklenince son form tarihi güncellenir, hekim onayına düşmez
reset role;
insert into storage.objects (bucket_id, name) values
  ('belgeler', 'c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/anamnez/dd000000-0000-4000-8000-0000000000a9/1.jpg');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select lives_ok($$select add_patient_document('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
  'dd000000-0000-4000-8000-0000000000a9', 'anamnez', current_date - 1, null, null,
  array['c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000004/anamnez/dd000000-0000-4000-8000-0000000000a9/1.jpg'])$$,
  'Resepsiyon anamnez formunu yükler');
select is((select last_form_at from patient_medical where patient_id = 'e0000000-0000-4000-8000-000000000004'),
  current_date - 1, 'Son yazılı form tarihi güncellenir');
select is((select status from patient_medical where patient_id = 'e0000000-0000-4000-8000-000000000004'),
  'onayli', 'Yalnızca form yüklemek hekim onayına düşürmez');

-- Ayarlar
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok($$select set_anamnez_settings('c0000000-0000-4000-8000-000000000001', 6::smallint, true, true, false, '{implant}')$$,
  '42501', null, 'Hekim anamnez ayarlarını değiştiremez');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$select set_anamnez_settings('c0000000-0000-4000-8000-000000000001', 6::smallint, true, true, true, '{implant,cekim}')$$,
  'Yönetici ayarları değiştirir');
select throws_ok($$select set_anamnez_settings('c0000000-0000-4000-8000-000000000001', 24::smallint, true, true, false, '{implant}')$$,
  '23514', null, 'Yalnızca 6 ya da 12 ay seçilebilir');

select * from finish();
rollback;
