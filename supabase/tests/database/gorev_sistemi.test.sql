-- =============================================================================
-- Görev sistemi (pgTAP). a..1 sahip+hekim, a..2 hekim, a..3 yönetici, a..4 resepsiyon,
-- a..5 asistan, a..7 muhasebe
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

set local role authenticated;

-- Hekim (a..2) → asistana görev verir, diğer hekime veremez
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$insert into tasks (clinic_id, title, assignee_member_id, patient_id)
  values ('c0000000-0000-4000-8000-000000000001', 'Test: seti hazırla',
          'b0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000001')$$,
  'Hekim asistana görev verir');
select is((select assigned_by from tasks where title = 'Test: seti hazırla'),
  'b0000000-0000-4000-8000-000000000002'::uuid, 'Görevi veren kişi kaydedilir');
select throws_ok($$insert into tasks (clinic_id, title, assignee_member_id)
  values ('c0000000-0000-4000-8000-000000000001', 'x', 'b0000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'Hekim başka hekime görev veremez');
select throws_ok($$insert into tasks (clinic_id, title, assignee_member_id)
  values ('c0000000-0000-4000-8000-000000000001', 'x', 'b0000000-0000-4000-8000-000000000007')$$,
  '42501', null, 'Hekim muhasebeye görev veremez');
select set_eq($$select member_id from task_assignees('c0000000-0000-4000-8000-000000000001')$$,
  $$values ('b0000000-0000-4000-8000-000000000002'::uuid), ('b0000000-0000-4000-8000-000000000004'::uuid),
           ('b0000000-0000-4000-8000-000000000005'::uuid)$$,
  'Hekimin Kime listesi: kendisi, asistan, resepsiyon');

-- Asistan (a..5): yalnızca kendine
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select throws_ok($$insert into tasks (clinic_id, title, assignee_member_id)
  values ('c0000000-0000-4000-8000-000000000001', 'x', 'b0000000-0000-4000-8000-000000000002')$$,
  '42501', null, 'Asistan hekime görev veremez');
select lives_ok($$insert into tasks (clinic_id, title, assignee_member_id)
  values ('c0000000-0000-4000-8000-000000000001', 'Test: kendime not', 'b0000000-0000-4000-8000-000000000005')$$,
  'Asistan kendine görev açar');
select throws_ok($$update tasks set title = 'değişti' where title = 'Test: seti hazırla'$$,
  '42501', null, 'Asistan hekimin verdiği görevi değiştiremez');
select lives_ok($$update tasks set done_at = now() where title = 'Test: seti hazırla'$$,
  'Asistan kendisine verilen görevi tamamlar');
select is((select done_by_member from tasks where title = 'Test: seti hazırla'),
  'b0000000-0000-4000-8000-000000000005'::uuid, 'Tamamlayan kişi kaydedilir');

-- Resepsiyon başkasının görevini tamamlayamaz
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok($$update tasks set done_at = null where title = 'Test: seti hazırla'$$,
  '42501', null, 'Resepsiyon asistanın görevini değiştiremez');

-- Yönetici (a..3): herkese; hastaya bağlı görev muhasebeye verilemez
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$insert into tasks (clinic_id, title, assignee_member_id)
  values ('c0000000-0000-4000-8000-000000000001', 'Test: rapor', 'b0000000-0000-4000-8000-000000000002')$$,
  'Yönetici hekime görev verir');
select throws_ok($$insert into tasks (clinic_id, title, assignee_member_id, patient_id)
  values ('c0000000-0000-4000-8000-000000000001', 'x', 'b0000000-0000-4000-8000-000000000007', 'e0000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'Hasta bilgisini göremeyen kişiye hastalı görev verilemez');

-- Hekim verdiği görevi silebilir
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$delete from tasks where title = 'Test: seti hazırla'$$, 'Görevi veren silebilir');

-- Kontroller
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok($$select log_check((select id from check_routines where clinic_id = 'c0000000-0000-4000-8000-000000000001' and title = 'Otoklav spor testi'), (now() at time zone 'Europe/Istanbul')::date, 'gecti', null, null)$$,
  '42501', null, 'Resepsiyon asistan kontrolünü kaydedemez');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select throws_ok($$select log_check((select id from check_routines where clinic_id = 'c0000000-0000-4000-8000-000000000001' and title = 'Otoklav spor testi'), (now() at time zone 'Europe/Istanbul')::date, 'yapildi', null, null)$$,
  '23514', null, 'Sonuç isteyen kontrol “yapıldı” ile geçilemez');
select lives_ok($$select log_check((select id from check_routines where clinic_id = 'c0000000-0000-4000-8000-000000000001' and title = 'Otoklav spor testi'), (now() at time zone 'Europe/Istanbul')::date, 'kaldi', '24-999', null)$$,
  'Asistan başarısız spor testini kaydeder');
select ok((select count(*) = 1 from tasks where source = 'kontrol' and title = 'Kontrol başarısız: Otoklav spor testi'
            and assignee_member_id = 'b0000000-0000-4000-8000-000000000003' and created_at >= now() - interval '1 minute'),
  'Başarısız kontrol yöneticiye görev açar');

-- Aranacaklar
select throws_ok($$select * from call_list('c0000000-0000-4000-8000-000000000001')$$, '42501', null,
  'Asistan arama listesini göremez');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select log_call('c0000000-0000-4000-8000-000000000001', c.patient_id, c.reason, c.ref_id, 'ulasilamadi', null)
  from call_list('c0000000-0000-4000-8000-000000000001') c where c.reason = 'gelmedi' limit 1;
select is((select count(*)::int from call_list('c0000000-0000-4000-8000-000000000001') where reason = 'gelmedi'), 0,
  'Ulaşılamayan hasta bugün listeden düşer');

select * from finish();
rollback;
