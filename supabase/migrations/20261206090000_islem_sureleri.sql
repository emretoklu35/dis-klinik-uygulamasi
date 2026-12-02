-- =============================================================================
-- Randevu süreleri: randevu türüne ve işleme göre varsayılan süre (dakika).
-- Randevu formunda tür ya da işlem seçilince süre kendiliğinden gelir; gerekirse elle değişir.
-- Yönetim Ayarlar → Randevu Süreleri'nden düzenler.
-- =============================================================================

alter table public.clinics
  add column visit_durations jsonb not null default
    '{"muayene":30,"tedavi":45,"kontrol":15,"cerrahi":90,"diger":30}'::jsonb
    check (jsonb_typeof(visit_durations) = 'object'),
  add column procedure_durations jsonb not null default
    '[{"name":"Kontrol muayenesi","min":15},{"name":"Diş taşı temizliği","min":30},
      {"name":"Dolgu","min":30},{"name":"Kanal tedavisi","min":60},{"name":"Diş çekimi","min":30},
      {"name":"İmplant cerrahisi","min":90},{"name":"Panoramik röntgen","min":15},
      {"name":"İmplant kontrolü","min":15},{"name":"Ortodonti kontrolü","min":15}]'::jsonb
    check (jsonb_typeof(procedure_durations) = 'array');

-- p_types: {"muayene":30, …}  p_procedures: [{"name":"Kanal tedavisi","min":60}, …]
create function public.set_appointment_durations(p_clinic uuid, p_types jsonb, p_procedures jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  k     text;
  v     jsonb;
  item  jsonb;
  names text[] := '{}';
  n     text;
  m     int;
begin
  if not private.has_permission(p_clinic, 'klinik.yonet') then
    raise exception 'Randevu sürelerini yalnızca sahip ve yönetici değiştirir.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_types) <> 'object' or jsonb_typeof(p_procedures) <> 'array' then
    raise exception 'Süre listesi geçersiz.' using errcode = '22023';
  end if;
  for k, v in select * from jsonb_each(p_types) loop
    if k not in ('muayene', 'tedavi', 'kontrol', 'cerrahi', 'diger')
       or jsonb_typeof(v) <> 'number' or (v #>> '{}')::int not between 10 and 240 then
      raise exception 'Randevu türü süreleri 10–240 dakika arasında olmalı.' using errcode = '22023';
    end if;
  end loop;
  if jsonb_array_length(p_procedures) > 40 then
    raise exception 'En fazla 40 işlem tanımlanabilir.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_procedures) loop
    n := btrim(item ->> 'name');
    m := (item ->> 'min')::int;
    if n is null or length(n) not between 1 and 80 then
      raise exception 'İşlem adı 1–80 karakter olmalı.' using errcode = '22023';
    end if;
    if m is null or m not between 10 and 240 then
      raise exception '“%” için süre 10–240 dakika arasında olmalı.', n using errcode = '22023';
    end if;
    if lower(n) = any (names) then
      raise exception '“%” listede iki kez var.', n using errcode = '22023';
    end if;
    names := names || lower(n);
  end loop;

  update public.clinics
     set visit_durations = p_types,
         procedure_durations = (
           select coalesce(jsonb_agg(jsonb_build_object('name', btrim(e ->> 'name'),
                                                        'min', (e ->> 'min')::int)), '[]'::jsonb)
             from jsonb_array_elements(p_procedures) e)
   where id = p_clinic;
end;
$$;

revoke execute on function public.set_appointment_durations(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.set_appointment_durations(uuid, jsonb, jsonb) to authenticated;
