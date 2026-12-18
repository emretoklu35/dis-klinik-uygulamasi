-- =============================================================================
-- Performans: büyük klinik verisinde yavaş sorgular (yük testiyle bulundu).
--
-- Ölçüm: 5.000 hasta, 21.000 randevu, 40.000 tedavi, 35.000 borç, 25.000 tahsilat.
--   * Bakiyeler (Görevler ekranı) 22,7 sn: borç/tahsilat yalnızca hastaya göre aranıyordu
--     ama indeks (klinik, hasta) sırasındaydı → her hasta için tablo taranıyordu.
--   * Doktor prim raporu 9,7 sn: borcun tedaviye bağlantısında indeks yoktu.
--   * Yarım kalan tedaviler 5,6 sn: hastanın sıradaki randevusu indekssiz aranıyordu.
--   * Ödeme kuralları (finance_access) her satırda yetkiyi ve "hekimin kendi hastası mı"
--     sorusunu baştan hesaplıyordu: hekim için bakiyeler 29 sn. Kurallar artık aynı sonucu
--     sorgu başına bir kez hesaplanan kümelerle verir:
--       odeme.tumu + izin  → kliniğin tüm kayıtları
--       yalnızca izin      → hekimin kendi hastaları (randevusu, tedavisi ya da planı olan;
--                            iptal / gelmedi randevular sayılmaz — is_own_patient ile aynı)
--     Taksit ve borç geçmişi kuralları, bağlı oldukları kaydın kuralını kullanır.
-- =============================================================================

create index if not exists patient_charges_patient_only_idx on public.patient_charges (patient_id);
create index if not exists patient_charges_treatment_idx on public.patient_charges (treatment_id)
  where treatment_id is not null;
create index if not exists patient_payments_patient_only_idx on public.patient_payments (patient_id);
create index if not exists patient_payments_day_idx on public.patient_payments (clinic_id, paid_on);
create index if not exists appointments_patient_time_idx on public.appointments (patient_id, starts_at);

create or replace function private.own_patient_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select a.patient_id from public.appointments a
   where a.doctor_member_id in (select private.my_member_ids())
     and a.status not in ('iptal', 'gelmedi') and a.patient_id is not null
  union
  select t.patient_id from public.treatments t
   where t.doctor_member_id in (select private.my_member_ids())
  union
  select tp.patient_id from public.treatment_plans tp
   where tp.doctor_member_id in (select private.my_member_ids())
$$;
revoke execute on function private.own_patient_ids() from public, anon;
grant execute on function private.own_patient_ids() to authenticated;

drop policy "borc okuma" on public.patient_charges;
create policy "borc okuma" on public.patient_charges for select to authenticated
  using (clinic_id in (select private.clinics_with('odeme.oku'))
         and (clinic_id in (select private.clinics_with('odeme.tumu'))
              or patient_id in (select private.own_patient_ids())));

drop policy "tahsilat okuma" on public.patient_payments;
create policy "tahsilat okuma" on public.patient_payments for select to authenticated
  using (clinic_id in (select private.clinics_with('odeme.oku'))
         and (clinic_id in (select private.clinics_with('odeme.tumu'))
              or patient_id in (select private.own_patient_ids())));

drop policy "odeme plani okuma" on public.payment_plans;
create policy "odeme plani okuma" on public.payment_plans for select to authenticated
  using (clinic_id in (select private.clinics_with('odeme.oku'))
         and (clinic_id in (select private.clinics_with('odeme.tumu'))
              or patient_id in (select private.own_patient_ids())));

-- Bağlı plan / borç kaydı görünüyorsa taksit / geçmiş de görünür (onların kuralı uygulanır)
drop policy "taksit okuma" on public.payment_installments;
create policy "taksit okuma" on public.payment_installments for select to authenticated
  using (exists (select 1 from public.payment_plans p where p.id = payment_installments.plan_id));

drop policy "borc gecmisi okuma" on public.charge_changes;
create policy "borc gecmisi okuma" on public.charge_changes for select to authenticated
  using (exists (select 1 from public.patient_charges c where c.id = charge_changes.charge_id));

drop policy "borc guncelleme" on public.patient_charges;
create policy "borc guncelleme" on public.patient_charges for update to authenticated
  using ((clinic_id in (select private.clinics_with('odeme.yaz'))
          and (clinic_id in (select private.clinics_with('odeme.tumu'))
               or patient_id in (select private.own_patient_ids())))
         or clinic_id in (select private.clinics_with('odeme.iptal')))
  with check ((clinic_id in (select private.clinics_with('odeme.yaz'))
               and (clinic_id in (select private.clinics_with('odeme.tumu'))
                    or patient_id in (select private.own_patient_ids())))
              or clinic_id in (select private.clinics_with('odeme.iptal')));
