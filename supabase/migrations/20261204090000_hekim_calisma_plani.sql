-- =============================================================================
-- Hekim çalışma planı: haftalık çalışma saatleri, öğle arası ve varsayılan koltuk.
-- Randevu formu saatleri hekimin planına göre açar; koltuk kendiliğinden atanır.
-- Planı olmayan hekim kliniğin açık olduğu tüm saatlerde çalışıyor sayılır.
-- =============================================================================

create table public.doctor_plans (
  member_id        uuid primary key,
  clinic_id        uuid not null references public.clinics (id),
  default_chair_id uuid,
  break_start      time,
  break_end        time,
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  foreign key (clinic_id, member_id) references public.clinic_members (clinic_id, id),
  foreign key (clinic_id, default_chair_id) references public.chairs (clinic_id, id),
  foreign key (clinic_id, updated_by) references public.clinic_members (clinic_id, id),
  check ((break_start is null) = (break_end is null)),
  check (break_end is null or break_end > break_start)
);

create table public.doctor_hours (
  member_id  uuid not null references public.doctor_plans (member_id) on delete cascade,
  clinic_id  uuid not null references public.clinics (id),
  weekday    smallint not null check (weekday between 1 and 7),
  starts     time not null,
  ends       time not null,
  primary key (member_id, weekday),
  check (ends > starts)
);

alter table public.doctor_plans enable row level security;
alter table public.doctor_hours enable row level security;

-- Randevu veren herkes (resepsiyon, hekim, yönetim) planları görür; yazma yalnızca fonksiyonla.
create policy doctor_plans_select on public.doctor_plans for select to authenticated
  using (clinic_id in (select private.clinics_with('randevu.oku')));
create policy doctor_hours_select on public.doctor_hours for select to authenticated
  using (clinic_id in (select private.clinics_with('randevu.oku')));

grant select on public.doctor_plans, public.doctor_hours to authenticated;

-- Planı bütünüyle kaydeder (yönetim). p_hours: [{"weekday":1,"starts":"09:00","ends":"18:00"}, …]
-- Listede olmayan gün = çalışmıyor.
create function public.save_doctor_plan(
  p_clinic uuid, p_member uuid, p_default_chair uuid,
  p_break_start time, p_break_end time, p_hours jsonb
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_open  time;
  v_close time;
  h       jsonb;
  v_day   smallint;
  v_s     time;
  v_e     time;
begin
  if not private.has_permission(p_clinic, 'klinik.yonet') then
    raise exception 'Çalışma planını yalnızca sahip ve yönetici değiştirir.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.member_roles r
     where r.clinic_id = p_clinic and r.member_id = p_member and r.role = 'hekim'
  ) then
    raise exception 'Çalışma planı yalnızca hekimler için girilir.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_hours, '[]'::jsonb)) <> 'array' then
    raise exception 'Çalışma saatleri listesi geçersiz.' using errcode = '22023';
  end if;

  select open_time, close_time into v_open, v_close from public.clinics where id = p_clinic;

  insert into public.doctor_plans (member_id, clinic_id, default_chair_id, break_start, break_end,
                                   updated_at, updated_by)
  values (p_member, p_clinic, p_default_chair, p_break_start, p_break_end, now(),
          private.current_member(p_clinic))
  on conflict (member_id) do update
    set default_chair_id = excluded.default_chair_id,
        break_start = excluded.break_start, break_end = excluded.break_end,
        updated_at = now(), updated_by = excluded.updated_by;

  delete from public.doctor_hours where member_id = p_member;

  for h in select * from jsonb_array_elements(coalesce(p_hours, '[]'::jsonb)) loop
    v_day := (h ->> 'weekday')::smallint;
    v_s := (h ->> 'starts')::time;
    v_e := (h ->> 'ends')::time;
    if v_s < v_open or v_e > v_close then
      raise exception 'Çalışma saatleri kliniğin açık olduğu % – % arasında olmalı.',
        to_char(v_open, 'HH24:MI'), to_char(v_close, 'HH24:MI') using errcode = '22023';
    end if;
    insert into public.doctor_hours (member_id, clinic_id, weekday, starts, ends)
    values (p_member, p_clinic, v_day, v_s, v_e);
  end loop;
end;
$$;

revoke execute on function public.save_doctor_plan(uuid, uuid, uuid, time, time, jsonb) from public, anon;
grant execute on function public.save_doctor_plan(uuid, uuid, uuid, time, time, jsonb) to authenticated;
