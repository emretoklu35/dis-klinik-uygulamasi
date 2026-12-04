-- =============================================================================
-- Hasta çağır: hekim bekleme salonundaki hastasını koltuğa çağırır,
-- resepsiyon çağrıyı Ana Sayfa'da görür ve hastayı yönlendirir (→ koltukta).
-- =============================================================================

alter table public.appointments add column called_at timestamptz;
grant select (called_at) on public.appointments to authenticated;

-- Çağır / çağrıyı geri al. Yalnızca randevunun kendi hekimi, hasta bekleme salonundayken.
create function public.call_patient(p_appointment uuid, p_cancel boolean default false)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  a public.appointments%rowtype;
begin
  select * into a from public.appointments where id = p_appointment;
  if not found then
    raise exception 'Randevu bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.has_permission(a.clinic_id, 'hasta.akis')
     or a.doctor_member_id is distinct from private.current_member(a.clinic_id) then
    raise exception 'Hastayı yalnızca randevunun hekimi çağırabilir.' using errcode = '42501';
  end if;
  if p_cancel then
    update public.appointments set called_at = null where id = p_appointment;
    return;
  end if;
  if a.arrived_at is null or a.seated_at is not null or a.finished_at is not null
     or a.checked_out_at is not null or a.status in ('iptal', 'gelmedi', 'tamamlandi') then
    raise exception 'Yalnızca bekleme salonundaki hasta çağrılabilir.' using errcode = '23514';
  end if;
  update public.appointments set called_at = now() where id = p_appointment;
end;
$$;
revoke execute on function public.call_patient(uuid, boolean) from public, anon;
grant execute on function public.call_patient(uuid, boolean) to authenticated;

-- Akış geri alınıp hasta yeniden bekleme salonuna (ya da öncesine) dönerse eski çağrı silinir.
create function private.appointment_clear_call()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.called_at is not null and new.seated_at is null
     and (old.seated_at is not null or new.arrived_at is null) then
    new.called_at := null;
  end if;
  return new;
end;
$$;
create trigger appointments_clear_call
  before update of seated_at, arrived_at on public.appointments
  for each row execute function private.appointment_clear_call();
