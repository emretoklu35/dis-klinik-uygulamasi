-- =============================================================================
-- Sonraki seans (pgTAP). a..2 hekim, a..4 resepsiyon, a..5 asistan
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

-- Dün biten (çıkışı yapılmış) bir seans: hasta e..006, hekim b..2
insert into appointments (id, clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type,
                          status, checked_out_at)
select 'aa000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-000000000001',
       'e0000000-0000-4000-8000-000000000006', 'b0000000-0000-4000-8000-000000000002',
       (select id from chairs where clinic_id = 'c0000000-0000-4000-8000-000000000001' order by name limit 1),
       (((now() at time zone 'Europe/Istanbul')::date - 1) + time '22:00') at time zone 'Europe/Istanbul',
       (((now() at time zone 'Europe/Istanbul')::date - 1) + time '22:45') at time zone 'Europe/Istanbul',
       'tedavi', 'tamamlandi', now() - interval '20 hours';

set local role authenticated;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok($$select set_next_visit('aa000000-0000-4000-8000-0000000000e1', 'Kanal 2. seans', 7, 45, null)$$,
  '42501', null, 'Resepsiyon sonraki seansı belirleyemez');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$select set_next_visit('aa000000-0000-4000-8000-0000000000e1', 'Kanal 2. seans', 7, 45, 'Apeks 21 mm')$$,
  'Hekim sonraki seansı belirler');
select is((select procedure || '/' || after_days || '/' || duration_min from next_visits
            where from_appointment = 'aa000000-0000-4000-8000-0000000000e1'),
  'Kanal 2. seans/7/45', 'İşlem, gün ve süre kaydedilir');

-- Randevu verilmeden çıkan hasta aranacaklara düşer
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is((select count(*)::int from call_list('c0000000-0000-4000-8000-000000000001')
            where reason = 'sonraki' and patient_id = 'e0000000-0000-4000-8000-000000000006'),
  1, 'Randevusuz çıkan hasta “Sonraki seans” olarak aranacaklara düşer');

-- Resepsiyon randevu verince sonraki seans kendiliğinden planlanmış olur
select lives_ok($$insert into appointments (clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type)
  select 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000006', 'b0000000-0000-4000-8000-000000000002',
         (select id from chairs where clinic_id = 'c0000000-0000-4000-8000-000000000001' order by name limit 1),
         (((now() at time zone 'Europe/Istanbul')::date + 7) + time '22:00') at time zone 'Europe/Istanbul',
         (((now() at time zone 'Europe/Istanbul')::date + 7) + time '22:45') at time zone 'Europe/Istanbul',
         'tedavi'$$, 'Resepsiyon randevu verir');
select ok((select booked_at is not null from next_visits where from_appointment = 'aa000000-0000-4000-8000-0000000000e1'),
  'Randevu verilince sonraki seans planlandı olur');
select is((select count(*)::int from call_list('c0000000-0000-4000-8000-000000000001')
            where reason = 'sonraki' and patient_id = 'e0000000-0000-4000-8000-000000000006'),
  0, 'Planlanan hasta aranacaklardan çıkar');

-- Asistan kapatamaz, resepsiyon kapatabilir
reset role;
update next_visits set booked_at = null, booked_appointment_id = null
 where from_appointment = 'aa000000-0000-4000-8000-0000000000e1';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select throws_ok($$select cancel_next_visit((select id from next_visits where from_appointment = 'aa000000-0000-4000-8000-0000000000e1'), 'x')$$,
  '42501', null, 'Asistan sonraki seansı kapatamaz');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select lives_ok($$select cancel_next_visit((select id from next_visits where from_appointment = 'aa000000-0000-4000-8000-0000000000e1'), 'Hasta istemiyor')$$,
  'Resepsiyon “hasta istemiyor” diye kapatır');

select * from finish();
rollback;
