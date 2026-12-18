-- Senaryo testlerinin oluşturduğu verileri siler (yalnızca "ZZ Senaryo" işaretli kayıtlar).
begin;
set local session_replication_role = replica;

create temp table zz_p on commit drop as
  select id from public.patients where first_name = 'ZZ Senaryo';
create temp table zz_t on commit drop as
  select id from public.treatments where patient_id in (select id from zz_p);
create temp table zz_a on commit drop as
  select id from public.appointments where patient_id in (select id from zz_p);
create temp table zz_pl on commit drop as
  select id from public.treatment_plans where patient_id in (select id from zz_p);
create temp table zz_pp on commit drop as
  select id from public.payment_plans where patient_id in (select id from zz_p);
create temp table zz_lj on commit drop as
  select id from public.lab_jobs where patient_id in (select id from zz_p);
create temp table zz_lv on commit drop as
  select id from public.staff_leaves where note = 'ZZ Senaryo';
create temp table zz_cc on commit drop as
  select id from public.cash_closings where note = 'ZZ Senaryo';

delete from public.audit_log where record_id in (
  select id from zz_p union all select id from zz_t union all select id from zz_a
  union all select id from zz_pl union all select id from zz_pp union all select id from zz_lj
  union all select id from zz_lv union all select id from zz_cc
  union all select id from public.patient_payments where patient_id in (select id from zz_p)
  union all select id from public.patient_charges where patient_id in (select id from zz_p));

delete from public.notifications where patient_id in (select id from zz_p) or leave_id in (select id from zz_lv)
  or appointment_id in (select id from zz_a);
delete from public.lab_job_events where job_id in (select id from zz_lj);
delete from public.payment_installments where plan_id in (select id from zz_pp);
delete from public.treatment_discounts where plan_id in (select id from zz_pl);
delete from public.treatment_plan_approvals where plan_id in (select id from zz_pl);
delete from public.consent_links where treatment_id in (select id from zz_t);
delete from public.treatment_expenses where treatment_id in (select id from zz_t);
delete from public.appointment_clinical where appointment_id in (select id from zz_a);
delete from public.appointment_requests where appointment_id in (select id from zz_a);

do $$
declare t text;
begin
  for t in select c.table_name from information_schema.columns c
             join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
            where c.table_schema = 'public' and c.column_name = 'patient_id' and x.table_type = 'BASE TABLE'
              and c.table_name not in ('treatments', 'treatment_plans', 'appointments')
  loop
    execute format('delete from public.%I where patient_id in (select id from zz_p)', t);
  end loop;
end $$;

delete from public.treatments where id in (select id from zz_t);
delete from public.treatment_plans where id in (select id from zz_pl);
delete from public.appointments where id in (select id from zz_a);
delete from public.staff_leaves where id in (select id from zz_lv);
delete from public.cash_closings where id in (select id from zz_cc);
delete from public.upgrade_requests where message like 'ZZ%';
delete from public.patients where id in (select id from zz_p);

-- Senaryonun değiştirdiği ayarları demo durumuna döndür
update public.clinic_subscriptions set status = 'aktif', doctor_seats = 3
 where clinic_id = 'c0000000-0000-4000-8000-000000000001';
update public.clinics set suspended_at = null, suspended_note = null
 where id = 'c0000000-0000-4000-8000-000000000001';

select 'kalan hasta', count(*) from public.patients where first_name = 'ZZ Senaryo';
commit;
