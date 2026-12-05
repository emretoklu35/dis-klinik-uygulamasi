-- =============================================================================
-- Hekim yalnızca kendi hastalarının ödeme bilgilerini görür.
-- Sahip, yönetici, muhasebe ve resepsiyon (kasa) tüm hastaları görür: odeme.tumu.
-- "Kendi hastası": hekimle iptal/gelmedi olmayan randevusu, hekimin yaptığı ya da
-- planladığı tedavisi ya da hekimin tedavi planı olan hasta.
-- Fiyat listesi değişmedi (hekim tedavi planında fiyatları görmeye devam eder).
-- =============================================================================

insert into public.role_permissions (role, permission) values
  ('sahip', 'odeme.tumu'), ('yonetici', 'odeme.tumu'),
  ('muhasebe', 'odeme.tumu'), ('resepsiyonist', 'odeme.tumu')
on conflict do nothing;

create function private.is_own_patient(p_clinic uuid, p_patient uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  with me as (select private.current_member(p_clinic) as id)
  select exists (
      select 1 from public.appointments a, me
       where a.clinic_id = p_clinic and a.patient_id = p_patient and a.doctor_member_id = me.id
         and a.status not in ('iptal', 'gelmedi'))
    or exists (
      select 1 from public.treatments t, me
       where t.clinic_id = p_clinic and t.patient_id = p_patient and t.doctor_member_id = me.id)
    or exists (
      select 1 from public.treatment_plans tp, me
       where tp.clinic_id = p_clinic and tp.patient_id = p_patient and tp.doctor_member_id = me.id)
$$;

-- Ödeme bilgisini görebilir mi / yazabilir mi
create function private.finance_access(p_clinic uuid, p_patient uuid, p_perm text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.has_permission(p_clinic, p_perm)
     and (private.has_permission(p_clinic, 'odeme.tumu') or private.is_own_patient(p_clinic, p_patient))
$$;

-- Uygulama hasta sayfasında Ödemeler sekmesini göstermek için sorar
create function public.can_see_patient_finance(p_patient uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select private.finance_access(p.clinic_id, p.id, 'odeme.oku') from public.patients p where p.id = p_patient),
    false)
$$;
revoke execute on function public.can_see_patient_finance(uuid) from public, anon;
grant execute on function public.can_see_patient_finance(uuid) to authenticated;

-- ---- Okuma kuralları -------------------------------------------------------
drop policy "borc okuma" on public.patient_charges;
create policy "borc okuma" on public.patient_charges for select to authenticated
  using (private.finance_access(clinic_id, patient_id, 'odeme.oku'));

drop policy "tahsilat okuma" on public.patient_payments;
create policy "tahsilat okuma" on public.patient_payments for select to authenticated
  using (private.finance_access(clinic_id, patient_id, 'odeme.oku'));

drop policy "odeme plani okuma" on public.payment_plans;
create policy "odeme plani okuma" on public.payment_plans for select to authenticated
  using (private.finance_access(clinic_id, patient_id, 'odeme.oku'));

drop policy "taksit okuma" on public.payment_installments;
create policy "taksit okuma" on public.payment_installments for select to authenticated
  using (exists (
    select 1 from public.payment_plans p
     where p.id = plan_id and private.finance_access(p.clinic_id, p.patient_id, 'odeme.oku')));

drop policy "borc gecmisi okuma" on public.charge_changes;
create policy "borc gecmisi okuma" on public.charge_changes for select to authenticated
  using (exists (
    select 1 from public.patient_charges c
     where c.id = charge_id and private.finance_access(c.clinic_id, c.patient_id, 'odeme.oku')));

-- ---- Yazma kuralları -------------------------------------------------------
drop policy "borc ekleme" on public.patient_charges;
create policy "borc ekleme" on public.patient_charges for insert to authenticated
  with check (
    private.finance_access(clinic_id, patient_id, 'odeme.yaz')
    and (treatment_id is null or clinic_id in (select private.clinics_with('tedavi.oku'))));

drop policy "borc guncelleme" on public.patient_charges;
create policy "borc guncelleme" on public.patient_charges for update to authenticated
  using (
    private.finance_access(clinic_id, patient_id, 'odeme.yaz')
    or clinic_id in (select private.clinics_with('odeme.iptal')))
  with check (
    private.finance_access(clinic_id, patient_id, 'odeme.yaz')
    or clinic_id in (select private.clinics_with('odeme.iptal')));

drop policy "tahsilat ekleme" on public.patient_payments;
create policy "tahsilat ekleme" on public.patient_payments for insert to authenticated
  with check (private.finance_access(clinic_id, patient_id, 'odeme.yaz'));

-- ---- Ödeme planı fonksiyonları ---------------------------------------------
-- create_payment_plan ve cancel_payment_plan güvenlik tanımlı (RLS'yi atlar);
-- hekim yalnızca kendi hastasında plan açabilsin / iptal edebilsin.
create function private.payment_plan_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null
     and not private.finance_access(new.clinic_id, new.patient_id, 'odeme.yaz') then
    raise exception 'Bu hastanın ödeme planında işlem yetkiniz yok.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger payment_plans_guard
  before insert or update on public.payment_plans
  for each row execute function private.payment_plan_guard();
