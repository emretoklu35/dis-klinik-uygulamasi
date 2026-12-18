-- =============================================================================
-- TDB tarifesi, anlaşmalı kurumlar ve yeniden fiyatlama testleri (pgTAP).
-- a..1 sahip+hekim, a..4 resepsiyon, a..5 asistan. Hasta e..2 seed'de "Örnek Sigorta"lı.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(21);

-- ----------------------------------------------------------------- Tarife verisi
select is((select count(*)::int from tariff_items where tariff_id = current_tariff('TDB', '2026-06-01')),
          294, 'TDB 2026 tarifesinde 294 işlem var');
select is((select count(distinct section)::int from tariff_items), 7, 'Tarife 7 bölümden oluşur');
select is((select amount from tariff_items where code = '2-4'), 337500, '2-4 Kompozit dolgu (bir yüzlü) ₺3.375,00 (KDV dahil)');
select is((select amount from tariff_items where code = '4-51'), 1375000, '4-51 Zirkonyum kron ₺13.750,00');
select is(current_tariff('TDB', '2025-12-31'), null, 'Yürürlükten önceki gün için tarife yok');
select is((select count(*)::int from tariff_items where amount < amount_ex), 0, 'KDV dahil tutar hiçbir satırda KDV hariçten küçük değil');

-- ----------------------------------------------------------------- Fiyat kuralı
select is(institution_rule(337500, 15, 0), 286875, '%15 indirim kuruşuyla');
select is(institution_rule(337500, 15, 1000), 287000, '%15 indirim, 10 TL''ye yuvarlı');
select is(institution_rule(250000, 10, 500), 225000, '%10 indirim, 5 TL''ye yuvarlı');
select is(institution_rule(333333, 0, 0), 333333, 'İndirimsiz tutar aynen kalır');

-- ----------------------------------------------------------------- Test işlemi
-- Kilitsiz, imzasız yeni bir planda "Dolgu" (klinikte ₺2.500, TDB 2-4) planlanır.
create temp table t_islem (plan_id uuid, id uuid);
grant select on t_islem to authenticated;
with p as (
  insert into treatment_plans (clinic_id, patient_id, title, doctor_member_id, is_active)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002',
          'Kurum testi', 'b0000000-0000-4000-8000-000000000001', false)
  returning id
), t as (
  insert into treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth, status,
                          kind, plan_id, amount, price_item_id)
  select 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002',
         'b0000000-0000-4000-8000-000000000001', current_date, 'Dolgu', '36', 'planlandi',
         'dolgu', p.id, 250000, 'f0000000-0000-4000-8000-000000000003'
    from p
  returning plan_id, id
)
insert into t_islem select plan_id, id from t;

-- ============================ ASİSTAN ========================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';

select throws_ok(
  $$insert into institutions (clinic_id, name, base) values ('c0000000-0000-4000-8000-000000000001', 'Asistan Kurumu', 'tdb')$$,
  '42501', null, 'Asistan kurum tanımlayamaz');

-- ============================ RESEPSİYON =====================================
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';

select is((select count(*)::int from institutions), 3, 'Resepsiyon kurumları görür');
select is((select count(*)::int from tariff_items), 294, 'Resepsiyon TDB tarifesini görür');
select throws_ok($$select reprice_open_treatments('e0000000-0000-4000-8000-000000000002')$$,
  '42501', null, 'Tedavi yazma yetkisi olmayan yeniden fiyatlayamaz');

-- ============================ SAHİP ==========================================
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';

select ok(reprice_open_treatments('e0000000-0000-4000-8000-000000000002') >= 1, 'Açık plandaki işlem yeniden fiyatlanır');
select results_eq(
  $$select amount, tdb_code, institution_id from treatments where id = (select id from t_islem)$$,
  $$values (287000, '2-4'::text, '9a000000-0000-4000-8000-000000000001'::uuid)$$,
  'Örnek Sigorta: TDB 2-4 − %15, 10 TL''ye yuvarlı; kod ve kurum saklanır');

update patients set institution_id = '9a000000-0000-4000-8000-000000000003'
 where id = 'e0000000-0000-4000-8000-000000000002';
select lives_ok($$select reprice_open_treatments('e0000000-0000-4000-8000-000000000002')$$, 'Kurum değişince yeniden fiyatlanır');
select is((select amount from treatments where id = (select id from t_islem)), 225000,
          'Klinik fiyatı − %10, 5 TL''ye yuvarlı');

update patients set institution_id = null where id = 'e0000000-0000-4000-8000-000000000002';
select lives_ok($$select reprice_open_treatments('e0000000-0000-4000-8000-000000000002')$$, 'Kurum kaldırılınca yeniden fiyatlanır');
select results_eq(
  $$select amount, institution_id from treatments where id = (select id from t_islem)$$,
  $$values (250000, null::uuid)$$,
  'Kurumsuz hastada klinik fiyatına döner');

create temp table t_kopya on commit drop as
  select copy_treatment_plan((select plan_id from t_islem), 'Kopya') as id;
select is((select tdb_code from treatments where plan_id = (select id from t_kopya)),
  '2-4', 'Plan kopyalanınca TDB kodu da gelir');

select * from finish();
rollback;
