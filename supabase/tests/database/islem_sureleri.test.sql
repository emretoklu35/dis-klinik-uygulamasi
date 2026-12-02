-- =============================================================================
-- Randevu süreleri (pgTAP). a..3 yönetici, a..2 hekim
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

set local role authenticated;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select (visit_durations ->> 'kontrol')::int from clinics
            where id = 'c0000000-0000-4000-8000-000000000001'), 15, 'Varsayılan kontrol süresi 15 dk');
select throws_ok($$select set_appointment_durations('c0000000-0000-4000-8000-000000000001',
  '{"muayene":30}', '[]')$$, '42501', null, 'Hekim süreleri değiştiremez');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$select set_appointment_durations('c0000000-0000-4000-8000-000000000001',
  '{"muayene":20,"tedavi":45,"kontrol":15,"cerrahi":90,"diger":30}',
  '[{"name":" Kanal tedavisi ","min":75}]')$$, 'Yönetici süreleri kaydeder');
select is((select procedure_durations from clinics where id = 'c0000000-0000-4000-8000-000000000001'),
  '[{"name":"Kanal tedavisi","min":75}]'::jsonb, 'İşlem adı kırpılarak kaydedilir');
select throws_ok($$select set_appointment_durations('c0000000-0000-4000-8000-000000000001',
  '{"muayene":5}', '[]')$$, '22023', null, 'Süre 10 dakikadan kısa olamaz');
select throws_ok($$select set_appointment_durations('c0000000-0000-4000-8000-000000000001',
  '{}', '[{"name":"Dolgu","min":30},{"name":"dolgu","min":45}]')$$,
  '22023', null, 'Aynı işlem iki kez girilemez');

select * from finish();
rollback;
