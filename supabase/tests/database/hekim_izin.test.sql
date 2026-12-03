-- =============================================================================
-- Hekim izinleri ve takvim (pgTAP). a..1 sahip+hekim (b..1), a..2 hekim (b..2), a..3 yönetici, a..4 resepsiyon
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

set local role authenticated;

-- 1) Hekim kendi için talep eder → onay bekler
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$select request_leave('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000002', '2030-03-04', '2030-03-04', null, null, null, 'kongre', 'Kongre')$$,
  'Hekim kendi için izin talep eder');
select is((select status::text from staff_leaves where member_id = 'b0000000-0000-4000-8000-000000000002'
            and first_day = '2030-03-04'), 'bekliyor', 'Hekim talebi onay bekler');
select throws_ok($$select request_leave('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000001', '2030-03-05', '2030-03-05', null, null, null, 'yillik', null)$$,
  '42501', null, 'Hekim başka hekim için izin isteyemez');
select throws_ok($$select request_leave('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000002', '2030-03-04', '2030-03-04', null, '14:00', '15:00', 'diger', null)$$,
  '22023', null, 'Aynı güne ikinci talep girilemez');

-- 2) Resepsiyon bekleyen talebi görmez, yanıtlayamaz
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is_empty($$select * from staff_leaves where first_day = '2030-03-04'$$,
  'Resepsiyon bekleyen talebi görmez');
select throws_ok($$select decide_leave((select id from staff_leaves limit 1), true, null)$$,
  '42501', null, 'Resepsiyon talebi yanıtlayamaz');

-- 3) Yönetici görür ve onaylar
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$select decide_leave((select id from staff_leaves where first_day = '2030-03-04'), true, null)$$,
  'Yönetici talebi onaylar');
select throws_ok($$select decide_leave((select id from staff_leaves where first_day = '2030-03-04'), false, 'x')$$,
  '22023', null, 'Yanıtlanmış talep yeniden yanıtlanamaz');

-- 4) Onaylı izni resepsiyon takvimde görür; türünü (kongre) görmez
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is((select reason from team_leaves('c0000000-0000-4000-8000-000000000001', '2030-03-04', '2030-03-04')),
  'izin', 'Onaylı izni resepsiyon türü gizli olarak görür');

-- 5) Yönetici doğrudan saatli izin girer → onaylı kaydedilir
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$select request_leave('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000001', '2030-03-05', '2030-03-05', null, '14:00', '18:00', 'diger', null)$$,
  'Yönetici doğrudan saatli izin girer');
select is((select status::text from staff_leaves where member_id = 'b0000000-0000-4000-8000-000000000001'
            and first_day = '2030-03-05'), 'onaylandi', 'Yönetimin girdiği izin onaylı kaydedilir');

-- 6) Hekim onaylı iznini silemez; reddedilen talep nedeniyle kalır
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok($$select delete_leave((select id from staff_leaves where first_day = '2030-03-04'))$$,
  '42501', null, 'Hekim onaylı izni silemez');
select request_leave('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000002', '2030-03-11', '2030-03-12', null, null, null, 'yillik', null);
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select decide_leave((select id from staff_leaves where first_day = '2030-03-11'), false, 'O hafta yoğun');
select is((select status::text || ' · ' || decision_note from staff_leaves where first_day = '2030-03-11'),
  'reddedildi · O hafta yoğun', 'Ret nedeniyle kaydedilir');

-- 7) Onaylı izne randevu verilemez; saatli iznin dışındaki saat serbest
reset role;
select throws_ok($$insert into appointments (clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
          'b0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000002',
          '2030-03-04 10:00+03', '2030-03-04 10:30+03', 'kontrol')$$,
  '23514', null, 'Tüm gün izinli hekime randevu verilemez');
select throws_ok($$insert into appointments (clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
          'b0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001',
          '2030-03-05 13:30+03', '2030-03-05 14:30+03', 'kontrol')$$,
  '23514', null, 'Saatli izne taşan randevu verilemez');
select lives_ok($$insert into appointments (clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
          'b0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001',
          '2030-03-05 10:00+03', '2030-03-05 10:30+03', 'kontrol')$$,
  'Saatli iznin dışındaki saate randevu verilir');

select * from finish();
rollback;
