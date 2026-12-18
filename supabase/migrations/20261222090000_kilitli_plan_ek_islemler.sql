-- =============================================================================
-- Kilitli (imzalı) plan varken seans kapatılamıyordu.
--
-- Plana bağlanmadan eklenen işlem (seansta "Bugün yapılan başka işlem", plansız tedavi
-- ekleme) hastanın uygulanan planına yazılıyordu. O plan hastaya imzalatılıp kilitlendiyse
-- kayıt reddediliyor ve close_visit tek işlem olduğu için seansın tamamı kapanmıyordu.
--
-- Artık imzalı plan olduğu gibi korunur; bu işlemler hastanın açık "Ek işlemler" planına
-- yazılır (yoksa oluşturulur). Ek plan uygulanan plan olmaz, imzalı plan öyle kalır. Ek plan
-- da imzalanıp kilitlenirse sonraki işlem için yeni bir "Ek işlemler" planı açılır.
-- Bir plana açıkça bağlanan işlem için kilit kuralı değişmedi.
-- =============================================================================

create or replace function private.treatments_assign_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_patient uuid;
  v_locked  boolean;
begin
  if new.plan_id is null then
    select id, locked_at is not null into new.plan_id, v_locked
      from public.treatment_plans
     where patient_id = new.patient_id and is_active;

    if new.plan_id is null then
      insert into public.treatment_plans (clinic_id, patient_id, title, doctor_member_id, is_active)
      values (new.clinic_id, new.patient_id, 'Tedavi planı', new.doctor_member_id, true)
      returning id into new.plan_id;
    elsif v_locked then
      -- İmzalı plana dokunma: açık ek plana yaz
      select id into new.plan_id
        from public.treatment_plans
       where patient_id = new.patient_id and not is_active and locked_at is null
         and title = 'Ek işlemler'
       order by created_at desc
       limit 1;
      if new.plan_id is null then
        insert into public.treatment_plans (clinic_id, patient_id, title, doctor_member_id, is_active)
        values (new.clinic_id, new.patient_id, 'Ek işlemler', new.doctor_member_id, false)
        returning id into new.plan_id;
      end if;
    end if;
  else
    select patient_id into v_patient from public.treatment_plans where id = new.plan_id;
    if v_patient is distinct from new.patient_id then
      raise exception 'Tedavi planı bu hastaya ait değil.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
