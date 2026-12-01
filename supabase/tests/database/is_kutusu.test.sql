-- =============================================================================
-- İş kutusu (pgTAP): saat dilimi ve KVKK takibi.
-- a..2 hekim, a..3 yönetici, a..4 resepsiyon, a..5 asistan. Demo klinik saati Europe/Istanbul.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

-- KVKK formu olmayan, yaklaşan randevusu da olmayan bir hasta
insert into patients (id, clinic_id, first_name, last_name, phone)
values ('e0000000-0000-4000-8000-0000000000aa', 'c0000000-0000-4000-8000-000000000001', 'Test', 'Kvkk', '0500 000 00 77');

-- Teyit bekleyen iki randevu: klinik saatiyle yarın 23:30 (sayılır) ve öbür gün 00:30 (sayılmaz)
insert into appointments (clinic_id, patient_id, doctor_member_id, chair_id, starts_at, ends_at, visit_type, status)
select 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000aa',
       'b0000000-0000-4000-8000-000000000002',
       (select id from chairs where clinic_id = 'c0000000-0000-4000-8000-000000000001' order by name desc limit 1),
       (((now() at time zone 'Europe/Istanbul')::date + v.d) + v.t) at time zone 'Europe/Istanbul',
       (((now() at time zone 'Europe/Istanbul')::date + v.d) + v.t + interval '20 minutes') at time zone 'Europe/Istanbul',
       'muayene', 'bekliyor'
from (values (1, time '23:30'), (2, time '00:30')) v(d, t);

set local role authenticated;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is((select missing_kvkk from work_inbox('c0000000-0000-4000-8000-000000000001')),
  (select count(*)::int from patients where clinic_id = 'c0000000-0000-4000-8000-000000000001'
     and archived_at is null and kvkk_signed_at is null),
  'Resepsiyon: KVKK formu olmayan tüm aktif hastalar sayılır (randevusu olmasa da)');
select ok((select missing_kvkk >= 1 from work_inbox('c0000000-0000-4000-8000-000000000001')),
  'Randevusu olmayan hasta da sayıma girer');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select ok((select missing_kvkk is not null from work_inbox('c0000000-0000-4000-8000-000000000001')),
  'Yönetici KVKK satırını görür');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select missing_kvkk from work_inbox('c0000000-0000-4000-8000-000000000001')), null,
  'Hekim KVKK satırını görmez');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select is((select missing_kvkk from work_inbox('c0000000-0000-4000-8000-000000000001')), null,
  'Asistan KVKK satırını görmez');

-- Teyit: klinik saatine göre "bugün ve yarın"
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is(
  (select unconfirmed from work_inbox('c0000000-0000-4000-8000-000000000001'))
  - (select count(*)::int from appointments a
      where a.clinic_id = 'c0000000-0000-4000-8000-000000000001' and a.status = 'bekliyor'
        and a.patient_id is distinct from 'e0000000-0000-4000-8000-0000000000aa'
        and a.starts_at >= now()
        and a.starts_at < (((now() at time zone 'Europe/Istanbul')::date + 2)::timestamp at time zone 'Europe/Istanbul')),
  1, 'Teyit: klinik saatiyle yarın 23:30 sayılır, öbür gün 00:30 sayılmaz');

-- Her rol yalnızca kendi işini görür
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select ok((select unconfirmed is null and late_installments is null and low_stock is null and waitlist is null
             from work_inbox('c0000000-0000-4000-8000-000000000001')),
  'Hekim resepsiyon, kasa ve stok satırlarını görmez');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select ok((select low_stock is not null and unconfirmed is null and late_installments is null
             from work_inbox('c0000000-0000-4000-8000-000000000001')),
  'Asistan yalnızca stok satırını görür');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select ok((select late_installments is not null and unconfirmed is null and low_stock is null
             from work_inbox('c0000000-0000-4000-8000-000000000001')),
  'Muhasebe yalnızca geciken taksit satırını görür');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select ok((select unconfirmed is not null and late_installments is not null and low_stock is not null
             from work_inbox('c0000000-0000-4000-8000-000000000001')),
  'Yönetici tüm satırları görür');

-- KVKK onamı elle işaretlenemez (yalnızca form yüklenerek)
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok($$update patients set kvkk_signed_at = now() where id = 'e0000000-0000-4000-8000-0000000000aa'$$,
  '42501', null, 'Resepsiyon KVKK onamını elle işaretleyemez');
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok($$update patients set kvkk_signed_at = now() where id = 'e0000000-0000-4000-8000-0000000000aa'$$,
  '42501', null, 'Hekim KVKK onamını elle işaretleyemez');

-- KVKK formu geçersiz sayılınca onam kalkar
reset role;
insert into storage.objects (bucket_id, name) values
  ('belgeler', 'c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-0000000000aa/kvkk/dd000000-0000-4000-8000-0000000000aa/1.jpg');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select add_patient_document('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000aa',
  'dd000000-0000-4000-8000-0000000000aa', 'kvkk', current_date - 1, null, null,
  array['c0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-0000000000aa/kvkk/dd000000-0000-4000-8000-0000000000aa/1.jpg']);
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select void_patient_document('dd000000-0000-4000-8000-0000000000aa', 'Yanlış hastaya yüklendi');
select is((select kvkk_signed_at from patients where id = 'e0000000-0000-4000-8000-0000000000aa'), null,
  'KVKK formu geçersiz sayılınca onam kalkar');

select * from finish();
rollback;
