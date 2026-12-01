-- =============================================================================
-- Klinik v2 testleri (pgTAP). a..1 sahip, a..2 hekim, a..4 resepsiyon, a..5 asistan, a..7 muhasebe
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

-- Test için bugüne bir randevu (hekim b..2, ilk koltuk, hasta e..1)
insert into appointments (id, clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type, status)
select 'aa000000-0000-4000-8000-0000000000f1', 'c0000000-0000-4000-8000-000000000001',
       'e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002',
       (select id from chairs where clinic_id = 'c0000000-0000-4000-8000-000000000001' order by name limit 1),
       date_trunc('day', now()) + interval '23 hours', date_trunc('day', now()) + interval '23 hours 30 minutes',
       'muayene', 'bekliyor';

set local role authenticated;

-- Asistan hastayı koltuğa alabilir
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select lives_ok($$select set_appointment_flow('aa000000-0000-4000-8000-0000000000f1', 'bekleme')$$, 'Asistan hastayı geldi olarak işaretler');
select is((select status::text from appointments where id = 'aa000000-0000-4000-8000-0000000000f1'), 'onaylandi', 'Gelen hasta onaylanmış sayılır');
select lives_ok($$select set_appointment_flow('aa000000-0000-4000-8000-0000000000f1', 'koltukta')$$, 'Koltuğa alınır');
select lives_ok($$select set_appointment_flow('aa000000-0000-4000-8000-0000000000f1', 'cikti')$$, 'Çıkış yapılır');
select is((select status::text from appointments where id = 'aa000000-0000-4000-8000-0000000000f1'), 'tamamlandi', 'Çıkışta randevu tamamlanır');
select lives_ok($$select set_appointment_flow('aa000000-0000-4000-8000-0000000000f1', 'geri')$$, 'Son adım geri alınır');
select ok((select checked_out_at is null and finished_at is not null from appointments where id = 'aa000000-0000-4000-8000-0000000000f1'), 'Geri alınca yalnızca çıkış silinir');

-- Muhasebe hasta akışını değiştiremez
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select throws_ok($$select set_appointment_flow('aa000000-0000-4000-8000-0000000000f1', 'bekleme')$$, '42501', null, 'Muhasebe hasta akışına dokunamaz');

-- Resepsiyon: mesaj kuyruğu izni olmayanı atlar
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
reset role;
update patients set whatsapp_ok = false where id = 'e0000000-0000-4000-8000-000000000002';
update patients set whatsapp_ok = true where id = 'e0000000-0000-4000-8000-000000000001';
set local role authenticated;
select results_eq(
  $$select queued, skipped from queue_messages('c0000000-0000-4000-8000-000000000001',
      array['e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002']::uuid[], 'whatsapp', 'recall', 'Merhaba {ad}')$$,
  $$values (1, 1)$$, 'İzni olmayan hasta kuyruğa yazılmaz');
select ok((select body not like '%{ad}%' from message_outbox where patient_id = 'e0000000-0000-4000-8000-000000000001' order by created_at desc limit 1), 'Ad yerine hastanın adı yazılır');
select lives_ok($$select set_message_automation('c0000000-0000-4000-8000-000000000001', 'dogum_gunu', true)$$, 'Resepsiyon otomasyonu açar');

-- Asistan mesaj gönderemez
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select throws_ok($$select * from queue_messages('c0000000-0000-4000-8000-000000000001', array['e0000000-0000-4000-8000-000000000001']::uuid[], 'sms', 'x', 'y')$$,
  '42501', null, 'Asistan toplu mesaj gönderemez');

-- Muhasebe kasayı kapatır; fark varsa sebep ister
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select throws_ok($$select close_cash_day('c0000000-0000-4000-8000-000000000001', date '2001-01-01', 500, null)$$,
  '23514', null, 'Fark varsa sebep zorunlu');
select lives_ok($$select close_cash_day('c0000000-0000-4000-8000-000000000001', date '2001-01-01', 0, null)$$, 'Farksız gün kapatılır');
select throws_ok($$select close_cash_day('c0000000-0000-4000-8000-000000000001', date '2001-01-01', 0, null)$$,
  '23505', null, 'Aynı gün ikinci kez kapatılamaz');

-- İş kutusu: muhasebe randevu sayılarını görmez
select is((select unconfirmed from work_inbox('c0000000-0000-4000-8000-000000000001')), null, 'Yetkisi olmayan kalem boş döner');

select * from finish();
rollback;
