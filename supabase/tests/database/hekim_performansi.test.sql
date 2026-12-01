-- =============================================================================
-- Hekim performansı raporu (pgTAP). a..1 sahip+hekim, a..2 hekim, a..4 resepsiyon, a..7 muhasebe
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

-- 2001 yılında yalnızca bu test verisi var: hekim b..2'ye bir seans, bir gelmeyen, bir iptal
insert into appointments (clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type,
                          status, arrived_at, seated_at)
select 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
       'b0000000-0000-4000-8000-000000000002',
       (select id from chairs where clinic_id = 'c0000000-0000-4000-8000-000000000001' order by name limit 1),
       timestamptz '2001-03-10 10:00+03' + (i || ' days')::interval,
       timestamptz '2001-03-10 10:45+03' + (i || ' days')::interval, 'tedavi',
       s::appointment_status,
       case when s = 'tamamlandi' then timestamptz '2001-03-10 09:50+03' end,
       case when s = 'tamamlandi' then timestamptz '2001-03-10 10:02+03' end
from (values (0, 'tamamlandi'), (1, 'gelmedi'), (2, 'iptal')) v(i, s);

set local role authenticated;

-- Sahip tüm hekimleri görür (veri olmasa da hekim rolündekiler listelenir)
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (select count(*)::int from report_doctor_performance('c0000000-0000-4000-8000-000000000001', '2001-03-01', '2001-03-31')),
  2, 'Sahip iki hekimi de görür');
select results_eq(
  $$select visits, patients, booked, no_show, cancelled, avg_wait_min, chair_minutes
    from report_doctor_performance('c0000000-0000-4000-8000-000000000001', '2001-03-01', '2001-03-31')
    where doctor_member_id = 'b0000000-0000-4000-8000-000000000002'$$,
  $$values (1, 1, 2, 1, 1, 12, 45)$$,
  'Seans, gelmeyen, iptal, bekleme ve koltuk süresi doğru sayılır');
select is(
  (select visits from report_doctor_performance('c0000000-0000-4000-8000-000000000001', '2001-03-01', '2001-03-31')
    where doctor_member_id = 'b0000000-0000-4000-8000-000000000001'),
  0, 'Verisi olmayan hekim sıfırla görünür');

-- Hekim yalnızca kendini görür
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select results_eq(
  $$select doctor_member_id from report_doctor_performance('c0000000-0000-4000-8000-000000000001', '2001-03-01', '2001-03-31')$$,
  $$values ('b0000000-0000-4000-8000-000000000002'::uuid)$$,
  'Hekim yalnızca kendi satırını görür');

-- Resepsiyon göremez; muhasebe diğer finansal raporlar gibi görür
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok(
  $$select * from report_doctor_performance('c0000000-0000-4000-8000-000000000001', '2001-03-01', '2001-03-31')$$,
  '42501', null, 'Resepsiyon hekim performansını göremez');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select lives_ok(
  $$select * from report_doctor_performance('c0000000-0000-4000-8000-000000000001', '2001-03-01', '2001-03-31')$$,
  'Muhasebe (rapor.oku) raporu görür');

-- Anonim çağıramaz
reset role;
set local role anon;
select throws_ok(
  $$select * from report_doctor_performance('c0000000-0000-4000-8000-000000000001', '2001-03-01', '2001-03-31')$$,
  '42501', null, 'Giriş yapmayan çağıramaz');

select * from finish();
rollback;
