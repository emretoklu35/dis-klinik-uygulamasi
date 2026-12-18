-- =============================================================================
-- Ödeme kuralları eşdeğerlik testi (pgTAP): hızlandırılmış okuma kuralları (20261222090400)
-- her rolde eski kuralla (private.finance_access) birebir aynı satırları gösterir.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);


-- Sahip
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
reset role;
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000001', 'patient_payments', coalesce(array_agg(id order by id), '{}')
  from public.patient_payments where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000001', 'patient_charges', coalesce(array_agg(id order by id), '{}')
  from public.patient_charges where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000001', 'payment_plans', coalesce(array_agg(id order by id), '{}')
  from public.payment_plans where private.finance_access(clinic_id, patient_id, 'odeme.oku');
grant select on beklenen to authenticated;
set local role authenticated;
select is((select coalesce(array_agg(id order by id), '{}') from patient_payments),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000001' and t = 'patient_payments'), 'Sahip: tahsilat kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from patient_charges),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000001' and t = 'patient_charges'), 'Sahip: borç kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from payment_plans),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000001' and t = 'payment_plans'), 'Sahip: ödeme planı kayıtları eski kuralla aynı');

-- Hekim B
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
reset role;
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000002', 'patient_payments', coalesce(array_agg(id order by id), '{}')
  from public.patient_payments where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000002', 'patient_charges', coalesce(array_agg(id order by id), '{}')
  from public.patient_charges where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000002', 'payment_plans', coalesce(array_agg(id order by id), '{}')
  from public.payment_plans where private.finance_access(clinic_id, patient_id, 'odeme.oku');
grant select on beklenen to authenticated;
set local role authenticated;
select is((select coalesce(array_agg(id order by id), '{}') from patient_payments),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000002' and t = 'patient_payments'), 'Hekim B: tahsilat kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from patient_charges),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000002' and t = 'patient_charges'), 'Hekim B: borç kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from payment_plans),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000002' and t = 'payment_plans'), 'Hekim B: ödeme planı kayıtları eski kuralla aynı');

-- Yönetici
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
reset role;
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000003', 'patient_payments', coalesce(array_agg(id order by id), '{}')
  from public.patient_payments where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000003', 'patient_charges', coalesce(array_agg(id order by id), '{}')
  from public.patient_charges where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000003', 'payment_plans', coalesce(array_agg(id order by id), '{}')
  from public.payment_plans where private.finance_access(clinic_id, patient_id, 'odeme.oku');
grant select on beklenen to authenticated;
set local role authenticated;
select is((select coalesce(array_agg(id order by id), '{}') from patient_payments),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000003' and t = 'patient_payments'), 'Yönetici: tahsilat kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from patient_charges),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000003' and t = 'patient_charges'), 'Yönetici: borç kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from payment_plans),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000003' and t = 'payment_plans'), 'Yönetici: ödeme planı kayıtları eski kuralla aynı');

-- Resepsiyon
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
reset role;
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000004', 'patient_payments', coalesce(array_agg(id order by id), '{}')
  from public.patient_payments where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000004', 'patient_charges', coalesce(array_agg(id order by id), '{}')
  from public.patient_charges where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000004', 'payment_plans', coalesce(array_agg(id order by id), '{}')
  from public.payment_plans where private.finance_access(clinic_id, patient_id, 'odeme.oku');
grant select on beklenen to authenticated;
set local role authenticated;
select is((select coalesce(array_agg(id order by id), '{}') from patient_payments),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000004' and t = 'patient_payments'), 'Resepsiyon: tahsilat kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from patient_charges),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000004' and t = 'patient_charges'), 'Resepsiyon: borç kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from payment_plans),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000004' and t = 'payment_plans'), 'Resepsiyon: ödeme planı kayıtları eski kuralla aynı');

-- Asistan
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
reset role;
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000005', 'patient_payments', coalesce(array_agg(id order by id), '{}')
  from public.patient_payments where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000005', 'patient_charges', coalesce(array_agg(id order by id), '{}')
  from public.patient_charges where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000005', 'payment_plans', coalesce(array_agg(id order by id), '{}')
  from public.payment_plans where private.finance_access(clinic_id, patient_id, 'odeme.oku');
grant select on beklenen to authenticated;
set local role authenticated;
select is((select coalesce(array_agg(id order by id), '{}') from patient_payments),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000005' and t = 'patient_payments'), 'Asistan: tahsilat kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from patient_charges),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000005' and t = 'patient_charges'), 'Asistan: borç kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from payment_plans),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000005' and t = 'payment_plans'), 'Asistan: ödeme planı kayıtları eski kuralla aynı');

-- Muhasebe
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
reset role;
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000007', 'patient_payments', coalesce(array_agg(id order by id), '{}')
  from public.patient_payments where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000007', 'patient_charges', coalesce(array_agg(id order by id), '{}')
  from public.patient_charges where private.finance_access(clinic_id, patient_id, 'odeme.oku');
create temp table if not exists beklenen (u text, t text, ids uuid[]);
insert into beklenen select 'a0000000-0000-4000-8000-000000000007', 'payment_plans', coalesce(array_agg(id order by id), '{}')
  from public.payment_plans where private.finance_access(clinic_id, patient_id, 'odeme.oku');
grant select on beklenen to authenticated;
set local role authenticated;
select is((select coalesce(array_agg(id order by id), '{}') from patient_payments),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000007' and t = 'patient_payments'), 'Muhasebe: tahsilat kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from patient_charges),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000007' and t = 'patient_charges'), 'Muhasebe: borç kayıtları eski kuralla aynı');
select is((select coalesce(array_agg(id order by id), '{}') from payment_plans),
  (select ids from beklenen where u = 'a0000000-0000-4000-8000-000000000007' and t = 'payment_plans'), 'Muhasebe: ödeme planı kayıtları eski kuralla aynı');

select * from finish();
rollback;
