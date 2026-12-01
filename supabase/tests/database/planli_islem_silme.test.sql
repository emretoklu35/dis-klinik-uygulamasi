-- =============================================================================
-- Planlanmış işlemi çıkarma testleri (pgTAP). a..2 hekim (üye b..2), a..3 yönetici; hasta e..2
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

insert into treatment_plans (clinic_id, patient_id, title, doctor_member_id)
values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002',
        'test-cikar', 'b0000000-0000-4000-8000-000000000002');
insert into treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth, status, kind, plan_id, amount)
select 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002',
       'b0000000-0000-4000-8000-000000000002', current_date, x.p, '16', x.s::treatment_status, 'dolgu', id, 250000
  from treatment_plans, (values ('test-c-plan', 'planlandi'), ('test-c-devam', 'devam')) as x(p, s)
 where title = 'test-cikar';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select throws_ok($$select remove_planned_treatment((select id from treatment_summaries('e0000000-0000-4000-8000-000000000002') where procedure = 'test-c-plan'))$$,
  '42501', null, 'Yönetici işlemi plandan çıkaramaz');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok($$select remove_planned_treatment((select id from treatments where procedure = 'test-c-devam'))$$,
  '23514', null, 'Başlanmış işlem çıkarılamaz');
select lives_ok($$select remove_planned_treatment((select id from treatments where procedure = 'test-c-plan'))$$,
  'Hekim planlanmış işlemi çıkarır');
select is((select count(*)::int from treatments where procedure = 'test-c-plan'), 0, 'İşlem plandan çıktı');

select lock_treatment_plan((select id from treatment_plans where title = 'test-cikar'));
update treatments set status = 'planlandi' where procedure = 'test-c-devam';
select throws_ok($$select remove_planned_treatment((select id from treatments where procedure = 'test-c-devam'))$$,
  '23514', null, 'Kilitli plandan işlem çıkarılamaz');

select * from finish();
rollback;
