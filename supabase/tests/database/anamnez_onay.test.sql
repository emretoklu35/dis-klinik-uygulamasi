-- =============================================================================
-- Anamnez onayı (pgTAP). a..2 hekim, a..4 resepsiyon, a..5 asistan, a..7 muhasebe
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

set local role authenticated;

-- Resepsiyon girer → onay bekler, hekime görev düşer
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select lives_ok($$insert into patient_medical (patient_id, clinic_id, allergies, conditions, anamnesis)
  values ('e0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', '{Penisilin}', '{Astım}',
          '{"astim": true}')$$, 'Resepsiyon anamnez girer');
select is((select status from patient_medical where patient_id = 'e0000000-0000-4000-8000-000000000005'),
  'onay_bekliyor', 'Hekim dışı giriş onay bekler');
select ok((select has_allergy_alert from patients where id = 'e0000000-0000-4000-8000-000000000005'),
  'Alerji uyarısı onayı beklemeden çalışır');
select is_empty('select * from patient_medical_notes', 'Resepsiyon hekimin klinik notunu göremez');
select throws_ok($$select approve_medical('e0000000-0000-4000-8000-000000000005')$$, '42501', null,
  'Resepsiyon onaylayamaz');
select throws_ok($$update patient_medical set status = 'onayli' where patient_id = 'e0000000-0000-4000-8000-000000000005'$$,
  '42501', null, 'Onay durumu doğrudan değiştirilemez');

reset role;
select is((select count(*)::int from tasks where patient_id = 'e0000000-0000-4000-8000-000000000005'
            and title = 'Anamnezi doğrula' and done_at is null and assignee_member_id is not null),
  1, 'Hastanın hekimine “Anamnezi doğrula” görevi düşer');
set local role authenticated;

-- Muhasebe göremez
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select is_empty('select * from patient_medical', 'Muhasebe sağlık bilgisini göremez');

-- Hekim onaylar → görev kapanır
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$select approve_medical('e0000000-0000-4000-8000-000000000005')$$, 'Hekim onaylar');
select is((select status || ':' || (approved_by = 'b0000000-0000-4000-8000-000000000002')::text
             from patient_medical where patient_id = 'e0000000-0000-4000-8000-000000000005'),
  'onayli:true', 'Onaylayan hekim kaydedilir');
reset role;
select is((select count(*)::int from tasks where patient_id = 'e0000000-0000-4000-8000-000000000005'
            and title = 'Anamnezi doğrula' and done_at is null), 0, 'Onayla birlikte görev kapanır');

select * from finish();
rollback;
