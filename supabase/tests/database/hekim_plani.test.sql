-- =============================================================================
-- Hekim çalışma planı (pgTAP). a..1 sahip+hekim, a..2 hekim, a..3 yönetici, a..4 resepsiyon
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

set local role authenticated;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$select save_doctor_plan('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002',
  'd0000000-0000-4000-8000-000000000003', '12:00', '13:00',
  '[{"weekday":1,"starts":"09:00","ends":"17:00"},{"weekday":3,"starts":"13:00","ends":"18:00"}]')$$,
  'Yönetici hekimin planını kaydeder');
select is((select count(*)::int from doctor_hours where member_id = 'b0000000-0000-4000-8000-000000000002'),
  2, 'Plan bütünüyle yenilenir (eski günler silinir)');
select is((select default_chair_id from doctor_plans where member_id = 'b0000000-0000-4000-8000-000000000002'),
  'd0000000-0000-4000-8000-000000000003'::uuid, 'Varsayılan koltuk kaydedilir');

select throws_ok($$select save_doctor_plan('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002',
  null, null, null, '[{"weekday":1,"starts":"07:00","ends":"17:00"}]')$$,
  '22023', null, 'Klinik saatleri dışına plan girilemez');
select throws_ok($$select save_doctor_plan('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000004',
  null, null, null, '[]')$$,
  '22023', null, 'Hekim olmayan üyeye plan girilemez');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok($$select save_doctor_plan('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002',
  null, null, null, '[]')$$,
  '42501', null, 'Hekim kendi planını değiştiremez');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select isnt_empty($$select * from doctor_hours where member_id = 'b0000000-0000-4000-8000-000000000002'$$,
  'Resepsiyon planları görür');
select throws_ok($$insert into doctor_hours (member_id, clinic_id, weekday, starts, ends)
  values ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 2, '09:00', '10:00')$$,
  '42501', null, 'Plan tabloya doğrudan yazılamaz');

select * from finish();
rollback;
