-- =============================================================================
-- Yıllık izin: hak ediş, gün sayımı, bakiye, talep ve görünürlük (pgTAP).
-- a..3 yönetici, a..4 resepsiyon, a..7 muhasebe (b..7)
-- Muhasebe bugünden 6 yıl 1 gün önce başlamış, 30 yaşında, açılış kullanımı 10 gün sayılır.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

update member_profiles
   set started_on = (now() at time zone 'Europe/Istanbul')::date - interval '6 years' - interval '1 day',
       birth_date = (now() at time zone 'Europe/Istanbul')::date - interval '30 years',
       leave_opening_used = 10, leave_tracked = true, leave_annual_override = null
 where member_id = 'b0000000-0000-4000-8000-000000000007';
delete from staff_leaves where member_id = 'b0000000-0000-4000-8000-000000000007';
insert into staff_leaves (clinic_id, member_id, first_day, last_day, reason, status, day_count, requested_by)
values ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002',
        '2030-05-06', '2030-05-07', 'kongre', 'onaylandi', 0, 'b0000000-0000-4000-8000-000000000002');

-- 1) Kanuni hak (kıdem ve yaş)
select is((select days from private.annual_leave_days(5, 30, null)), 14, '5. yıl 14 gün');
select is((select days from private.annual_leave_days(6, 30, null)), 20, '6. yıl 20 gün');
select is((select days from private.annual_leave_days(15, 30, null)), 26, '15. yıl 26 gün');
select is((select days from private.annual_leave_days(2, 50, null)), 20, '50 yaş ve üstü en az 20 gün');
select is((select days from private.annual_leave_days(1, 18, null)), 20, '18 yaş ve altı en az 20 gün');
select is((select rule from private.annual_leave_days(2, 30, 25::smallint)), 'Klinik kararı',
  'Klinik kanundan fazlasını verebilir');

-- 2) Gün sayımı: Pazar ve resmi tatil düşülmez, arife yarım gün
select is(private.leave_day_count('c0000000-0000-4000-8000-000000000001', '2026-10-26', '2026-10-31', false),
  4.5::numeric, '28 Ekim yarım, 29 Ekim sayılmaz');
select is(private.leave_day_count('c0000000-0000-4000-8000-000000000001', '2026-12-13', '2026-12-13', false),
  0::numeric, 'Pazar sayılmaz');
select is(private.leave_day_count('c0000000-0000-4000-8000-000000000001', '2026-12-14', '2026-12-14', true),
  0.5::numeric, 'Yarım gün 0,5');

set local role authenticated;

-- 3) Çalışan yalnızca kendi bakiyesini görür
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}';
select is((select count(*)::int from leave_balances('c0000000-0000-4000-8000-000000000001')), 1,
  'Çalışan yalnızca kendi bakiyesini görür');
select is((select entitled || ' / ' || remaining from leave_balances('c0000000-0000-4000-8000-000000000001')),
  '90 / 80.0', '5 × 14 + 20 = 90 gün hak, açılış 10 düşer');
select is((select (years -> 0 ->> 'left')::numeric from leave_balances('c0000000-0000-4000-8000-000000000001')), 4::numeric,
  'Kullanım en eski yılın hakkından düşülür');

-- 4) Talep: bakiye, yarım gün, saat kuralı
select lives_ok($$select request_leave('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000007', '2030-03-04', '2030-03-10', null, null, null, 'yillik', null)$$,
  'Çalışan yıllık izin ister');
select is((select pending from leave_balances('c0000000-0000-4000-8000-000000000001')), 6::numeric,
  'Pazartesi–Pazar talebi 6 gün bekler');
select throws_ok($$select request_leave('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000007', '2030-04-01', '2030-06-29', null, null, null, 'yillik', null)$$,
  '22023', null, 'Kalan izni aşan talep girilemez');
select throws_ok($$select request_leave('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000007', '2030-03-12', '2030-03-12', null, '10:00', '12:00', 'yillik', null)$$,
  '22023', null, 'Yıllık izin saatli girilmez');
select lives_ok($$select request_leave('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000007', '2030-03-11', '2030-03-11', 'sabah', null, null, 'yillik', null)$$,
  'Yarım gün izin istenir');
select is((select starts || '–' || ends || ' · ' || day_count from staff_leaves
            where member_id = 'b0000000-0000-4000-8000-000000000007' and first_day = '2030-03-11'),
  '09:00:00–13:30:00 · 0.5', 'Sabah yarım günü açılıştan gün ortasına');

-- 5) Ekip arkadaşının izin türü ve kaydı görünmez
select is((select reason from team_leaves('c0000000-0000-4000-8000-000000000001', '2030-05-06', '2030-05-06')
            where member_id = 'b0000000-0000-4000-8000-000000000002'), 'izin',
  'Ekip arkadaşı izin türünü görmez');
select is_empty($$select * from staff_leaves where member_id <> 'b0000000-0000-4000-8000-000000000007'$$,
  'Başkasının izin kaydı okunamaz');

-- 6) Ayarları yalnızca yönetim değiştirir; yönetim onaylayınca kullanılan artar
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok($$select set_leave_settings('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000007', true, 0, null)$$, '42501', null,
  'Resepsiyon izin ayarı değiştiremez');

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select decide_leave((select id from staff_leaves where member_id = 'b0000000-0000-4000-8000-000000000007'
                      and first_day = '2030-03-04'), true, null);
select set_leave_settings('c0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000007', true, 10, 22::smallint);
select is((select used || ' / ' || entitled from leave_balances('c0000000-0000-4000-8000-000000000001')
            where member_id = 'b0000000-0000-4000-8000-000000000007'),
  '6.0 / 132', 'Onaylı izin kullanılana geçer; klinik kararı 22 gün her yıla uygulanır');

select * from finish();
rollback;
