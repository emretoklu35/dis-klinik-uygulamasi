-- =============================================================================
-- Planlanmış işlemi plandan çıkarma
--
-- Yalnızca henüz başlanmamış ("planlandi") işlem, kilitli olmayan planda, hekim tarafından
-- çıkarılır. Ücreti borca geçmiş, gider, malzeme, röntgen ya da not bağlanmış işlem çıkarılamaz.
-- (Şemadan hızlı eklemede yanlış dokunuşu geri almak için.)
-- =============================================================================

create function public.remove_planned_treatment(p_treatment uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_t public.treatments%rowtype;
begin
  select * into v_t from public.treatments where id = p_treatment;
  if not found then
    raise exception 'İşlem bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_t.clinic_id, 'tedavi.yaz') then
    raise exception 'İşlemi yalnızca hekim çıkarabilir.' using errcode = '42501';
  end if;
  if v_t.status <> 'planlandi' then
    raise exception 'Başlanmış ya da tamamlanmış işlem plandan çıkarılamaz.' using errcode = '23514';
  end if;
  if exists (select 1 from public.treatment_plans where id = v_t.plan_id and locked_at is not null) then
    raise exception 'Plan kilitli; işlem çıkarılamaz.' using errcode = '23514';
  end if;
  if exists (select 1 from public.patient_charges where treatment_id = p_treatment)
     or exists (select 1 from public.treatment_expenses where treatment_id = p_treatment)
     or exists (select 1 from public.stock_movements where treatment_id = p_treatment)
     or exists (select 1 from public.patient_notes where treatment_id = p_treatment)
     or exists (select 1 from public.radiographs where treatment_id = p_treatment) then
    raise exception 'Bu işleme bağlı kayıt var; plandan çıkarılamaz.' using errcode = '23514';
  end if;
  delete from public.treatments where id = p_treatment;
end;
$$;
revoke execute on function public.remove_planned_treatment(uuid) from public, anon;
grant execute on function public.remove_planned_treatment(uuid) to authenticated;
