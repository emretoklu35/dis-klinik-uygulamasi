-- =============================================================================
-- Kasa kilidi testleri (pgTAP): kapanan günün nakit kayıtları değişmez; sahip/yönetici
-- gerekçeyle yeniden açar. a..1 sahip, a..3 yönetici, a..4 resepsiyon, a..7 muhasebe; hasta e..2
-- Test günü olarak geçmiş bir gün kullanılır (bugünün gerçek kasasına dokunmaz).
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

create temp table t_gun as
select coalesce(min(paid_on), current_date) - 1000 as gun from public.patient_payments;
grant select on t_gun to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';

insert into patient_payments (clinic_id, patient_id, amount, method, paid_on, note)
select 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 50000, 'nakit', gun, 'test-kasa'
  from t_gun;
select lives_ok(
  $$select close_cash_day('c0000000-0000-4000-8000-000000000001', (select gun from t_gun), 50000, null)$$,
  'Resepsiyon günü kapatır');

select throws_ok(
  $$insert into patient_payments (clinic_id, patient_id, amount, method, paid_on)
    select 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 1000, 'nakit', gun from t_gun$$,
  '23514', null, 'Kapanan güne nakit ödeme yazılamaz');
select lives_ok(
  $$insert into patient_payments (clinic_id, patient_id, amount, method, paid_on, note)
    select 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 1000, 'kredi_karti', gun, 'test-kart' from t_gun$$,
  'Kapanan güne kartla ödeme yazılabilir');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok(
  $$update patient_payments set cancelled_at = now(), cancel_reason = 'test' where note = 'test-kasa'$$,
  '23514', null, 'Kapanan günün nakit ödemesi iptal edilemez');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select lives_ok(
  $$select mark_payment_invoiced((select id from patient_payments where note = 'test-kasa'), 'TEST-1')$$,
  'Kapanan günün ödemesine fatura işaretlenebilir');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok(
  $$select reopen_cash_day('c0000000-0000-4000-8000-000000000001', (select gun from t_gun), 'test')$$,
  '42501', null, 'Resepsiyon kasayı yeniden açamaz');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select throws_ok(
  $$select reopen_cash_day('c0000000-0000-4000-8000-000000000001', (select gun from t_gun), '  ')$$,
  '23514', null, 'Gerekçesiz yeniden açılamaz');
select lives_ok(
  $$select reopen_cash_day('c0000000-0000-4000-8000-000000000001', (select gun from t_gun), 'test-gec-hasta')$$,
  'Yönetici kasayı gerekçeyle yeniden açar');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select results_eq(
  $$with x as (update patient_payments set cancelled_at = now(), cancel_reason = 'test'
               where note = 'test-kasa' returning 1) select count(*)::int from x$$,
  array[1], 'Açık kasada sahip nakit ödemeyi iptal edebilir');
select lives_ok(
  $$select close_cash_day('c0000000-0000-4000-8000-000000000001', (select gun from t_gun), 0, null)$$,
  'Kasa yeniden sayılıp kapatılır');
select results_eq(
  $$select reopened_by_name is not null, reopen_reason, expected_cash from cash_closings
     where day = (select gun from t_gun) order by created_at$$,
  $$values (true, 'test-gec-hasta'::text, 50000), (false, null::text, 0)$$,
  'Kapanış geçmişi saklanır: yeniden açan ve sebebi, yeni sayım');

select * from finish();
rollback;
