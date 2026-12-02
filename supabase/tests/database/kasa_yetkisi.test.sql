-- =============================================================================
-- Kasa yetkisi (pgTAP). a..2 hekim, a..4 resepsiyon, a..7 muhasebe
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

insert into cash_closings (clinic_id, day, expected_cash, counted_cash, note, closed_by_name)
values ('c0000000-0000-4000-8000-000000000001', date '2001-02-02', 0, 0, null, 'Test');

set local role authenticated;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*)::int from cash_closings where day = date '2001-02-02'), 0, 'Hekim kasa kapanışlarını göremez');
select isnt_empty($$select * from patient_payments where patient_id = 'e0000000-0000-4000-8000-000000000002'$$,
  'Hekim hastanın ödemelerini görmeye devam eder');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is((select count(*)::int from cash_closings where day = date '2001-02-02'), 1, 'Resepsiyon kasa kapanışını görür');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select is((select count(*)::int from cash_closings where day = date '2001-02-02'), 1, 'Muhasebe kasa kapanışını görür');

select * from finish();
rollback;
