-- =============================================================================
-- TDB tarifesi, anlaşmalı kurumlar ve yeniden fiyatlama testleri (pgTAP).
-- a..1 sahip+hekim, a..4 resepsiyon, a..5 asistan. Hasta e..2 seed'de "Örnek Sigorta"lı.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(35);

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

-- Seans kapatma testi için hastanın açık bir randevusu
create temp table t_randevu as
  select id from appointments
   where patient_id = 'e0000000-0000-4000-8000-000000000002' and status in ('bekliyor', 'onaylandi')
   order by starts_at limit 1;
grant select on t_randevu to authenticated;

-- Hasta seed'deki gibi Örnek Sigorta'lı olsun (yerelde elle değiştirilmiş olabilir)
update patients set institution_id = '9a000000-0000-4000-8000-000000000001'
 where id = 'e0000000-0000-4000-8000-000000000002';

-- Aynı planda iki dişlik dolgu (fiyat kalemiyle) ve fiyat kalemi olmadan doğrudan TDB'den
-- seçilmiş kanal tedavisi (2-27)
create temp table t_ek (ad text, id uuid);
grant select on t_ek to authenticated;
with t as (
  insert into treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth, status,
                          kind, plan_id, amount, price_item_id, tdb_code)
  values
    ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002',
     'b0000000-0000-4000-8000-000000000001', current_date, 'Dolgu', '24, 25', 'planlandi',
     'dolgu', (select plan_id from t_islem), 250000, 'f0000000-0000-4000-8000-000000000003', null),
    ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002',
     'b0000000-0000-4000-8000-000000000001', current_date, 'Kanal tedavisi', '46', 'planlandi',
     'kanal', (select plan_id from t_islem), 100, null, '2-27')
  returning id, procedure
)
insert into t_ek select case when procedure = 'Dolgu' then 'iki-dis' else 'tdb' end, id from t;

-- ----------------------------------------------------------------- Diş sayısı
select is(private.tooth_count('24, 25'), 2, 'İki diş sayılır');
select is(private.tooth_count('11 21  31'), 3, 'Boşlukla ayrılmış dişler sayılır');
select is(private.tooth_count(null), 1, 'Diş yoksa 1');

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
select is((select amount from treatments where id = (select id from t_ek where ad = 'iki-dis')), 574000,
          'TDB fiyatı diş başınadır: iki dişte 2 × ₺2.870');
select results_eq(
  $$select amount, tdb_code from treatments where id = (select id from t_ek where ad = 'tdb')$$,
  $$select institution_rule((select amount from tariff_items where code = '2-27'), 15, 1000), '2-27'::text$$,
  'Fiyat kalemi olmadan TDB''den seçilen işlem de yeniden fiyatlanır');

update patients set institution_id = '9a000000-0000-4000-8000-000000000003'
 where id = 'e0000000-0000-4000-8000-000000000002';
select lives_ok($$select reprice_open_treatments('e0000000-0000-4000-8000-000000000002')$$, 'Kurum değişince yeniden fiyatlanır');
select is((select amount from treatments where id = (select id from t_islem)), 225000,
          'Klinik fiyatı − %10, 5 TL''ye yuvarlı');
select is((select amount from treatments where id = (select id from t_ek where ad = 'iki-dis')), 225000,
          'Klinik fiyatına bağlı kurumda dişe göre çarpılmaz');

update patients set institution_id = null where id = 'e0000000-0000-4000-8000-000000000002';
select lives_ok($$select reprice_open_treatments('e0000000-0000-4000-8000-000000000002')$$, 'Kurum kaldırılınca yeniden fiyatlanır');
select results_eq(
  $$select amount, institution_id from treatments where id = (select id from t_islem)$$,
  $$values (250000, null::uuid)$$,
  'Kurumsuz hastada klinik fiyatına döner');
select is((select amount from treatments where id = (select id from t_ek where ad = 'tdb')),
          (select institution_rule((select amount from tariff_items where code = '2-27'), 15, 1000)),
          'Fiyat kalemi olmayan TDB işlemi kurum kalkınca elle girilmiş gibi kalır');

create temp table t_kopya on commit drop as
  select copy_treatment_plan((select plan_id from t_islem), 'Kopya') as id;
select is((select tdb_code from treatments where plan_id = (select id from t_kopya) and tooth = '36'),
  '2-4', 'Plan kopyalanınca TDB kodu da gelir');

-- ----------------------------------------------------------------- Borç
update patients set institution_id = '9a000000-0000-4000-8000-000000000001'
 where id = 'e0000000-0000-4000-8000-000000000002';
select reprice_open_treatments('e0000000-0000-4000-8000-000000000002');
update treatments set status = 'tamamlandi' where id = (select id from t_ek where ad = 'iki-dis');
set constraints all immediate;  -- borç, işlem sonunda çalışan tetikleyiciyle yazılır
select results_eq(
  $$select amount, list_amount from patient_charges where treatment_id = (select id from t_ek where ad = 'iki-dis')$$,
  $$values (574000, 250000)$$,
  'Kurum fiyatlı planlı işlem tamamlanınca borç kurum fiyatıyla yazılır');

select lives_ok(
  format($$select close_visit(%L, %L::jsonb)$$,
    (select id from t_randevu),
    jsonb_build_object(
      'new_treatments', jsonb_build_array(jsonb_build_object(
        'procedure', 'test-kurum-dolgu', 'tooth', '11, 12', 'amount', 574000,
        'price_item_id', 'f0000000-0000-4000-8000-000000000003',
        'institution_id', '9a000000-0000-4000-8000-000000000001', 'tdb_code', '2-4')),
      'note', jsonb_build_object('body', 'test-kurum-seans', 'teeth', jsonb_build_array())
    )::text),
  'Seansta kurum fiyatlı yeni işlem kaydedilir');
select results_eq(
  $$select institution_id, tdb_code, price_item_id from treatments where procedure = 'test-kurum-dolgu'$$,
  $$values ('9a000000-0000-4000-8000-000000000001'::uuid, '2-4'::text, 'f0000000-0000-4000-8000-000000000003'::uuid)$$,
  'Seansta eklenen işlemde fiyatın kaynağı saklanır');
select results_eq(
  $$select amount, list_amount, adjust_note from patient_charges where description = 'test-kurum-dolgu'$$,
  $$values (574000, 250000, 'Anlaşmalı kurum fiyatı'::text)$$,
  'Kurum fiyatı liste fiyatından farklı olsa da borç yazılır (notuyla)');
select is((select amount from treatments where procedure = 'test-kurum-dolgu'), 574000,
  'Seansta eklenen işlemin ücreti işleme de yazılır');
select is((select count(*)::int from patient_charges c join treatments t on t.id = c.treatment_id
            where t.procedure = 'test-kurum-dolgu'), 1,
  'Seansta eklenen işleme tek borç yazılır');
select ok((select count(*) from patient_charges
            where treatment_id = (select id from t_ek where ad = 'iki-dis')) = 1,
  'Tamamlanan işleme tek borç yazılır');

select * from finish();
rollback;
