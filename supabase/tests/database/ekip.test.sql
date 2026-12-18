-- =============================================================================
-- Ekip profili, rehber ve doğum günü (pgTAP).
-- a..3 yönetici, a..4 resepsiyon (b..4), a..5 asistan (b..5), b..6 ekran tableti, b..7 muhasebe
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

create temp table today_tr as
  select extract(day from (now() at time zone 'Europe/Istanbul'))::smallint as d,
         extract(month from (now() at time zone 'Europe/Istanbul'))::smallint as m;
grant select on today_tr to authenticated;

set local role authenticated;

-- 1) Asistan kendi profilini kaydeder: cep paylaşılmıyor, doğum günü (bugün) paylaşılıyor
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
select lives_ok($$select save_my_profile('c0000000-0000-4000-8000-000000000001', 'Dahili 120',
  '0500 000 00 15', false, null, (select make_date(1992, m, d) from today_tr), true)$$,
  'Çalışan kendi profilini kaydeder');
select throws_ok($$select save_my_profile('c0000000-0000-4000-8000-000000000001', null, null, false,
  null, null, true)$$, '22023', null, 'Doğum tarihi girmeden doğum günü paylaşılamaz');

-- 2) Resepsiyon rehberde cebi görmez, doğum gününü görür; profil tablosunu okuyamaz
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is((select mobile_phone from team_directory('c0000000-0000-4000-8000-000000000001')
            where member_id = 'b0000000-0000-4000-8000-000000000005'), null,
  'Paylaşılmayan cep telefonu rehberde görünmez');
select is((select birthday_month from team_directory('c0000000-0000-4000-8000-000000000001')
            where member_id = 'b0000000-0000-4000-8000-000000000005'), (select m from today_tr),
  'Paylaşılan doğum günü rehberde görünür');
select is_empty($$select * from member_profiles where member_id = 'b0000000-0000-4000-8000-000000000005'$$,
  'Başkasının profilinin tamamı okunamaz');
select is((select count(*)::int from team_directory('c0000000-0000-4000-8000-000000000001')
            where member_id = 'b0000000-0000-4000-8000-000000000006'), 0,
  'Mesai ekranı tableti rehberde yok');
select throws_ok($$select save_member_profile('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000005', 'x', null, null, null, null, null)$$,
  '42501', null, 'Resepsiyon başkasının bilgisini değiştiremez');

-- 3) Yönetici cebi görür, iş bilgisini kaydeder; paylaşım tercihi değişmez
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is((select mobile_phone from team_directory('c0000000-0000-4000-8000-000000000001')
            where member_id = 'b0000000-0000-4000-8000-000000000005'), '0500 000 00 15',
  'Yönetim cep telefonunu görür');
select lives_ok($$select save_member_profile('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000005', 'Baş asistan', 'Dahili 120', '0500 000 00 15', null, '2022-02-01', (select make_date(1992, m, d) from today_tr))$$,
  'Yönetici iş bilgilerini kaydeder');

-- 4) Kutlama
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select lives_ok($$select wish_birthday('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000005')$$,
  'Ekip arkadaşı doğum gününü kutlar');
select throws_ok($$select wish_birthday('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000007')$$,
  '22023', null, 'Paylaşılmayan doğum günü kutlanamaz');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';
-- Önceden gelmiş kutlamalar da olabilir: kişinin gördüğü sayı tablodaki gerçek sayıyla aynı olmalı
create temp table t_gorulen as
select count(*)::int as n,
       count(*) filter (where from_member = 'b0000000-0000-4000-8000-000000000004')::int as resepsiyon
  from birthday_wishes where member_id = 'b0000000-0000-4000-8000-000000000005';
reset role;
select ok(
  (select n = (select count(*)::int from birthday_wishes
                where member_id = 'b0000000-0000-4000-8000-000000000005') and resepsiyon = 1
     from t_gorulen),
  'Doğum günü sahibi kendisine gelen tüm kutlamaları görür');

select * from finish();
rollback;
