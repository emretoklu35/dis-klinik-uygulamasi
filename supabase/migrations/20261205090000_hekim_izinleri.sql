-- =============================================================================
-- Hekim izinleri ve kapalı saatler: hekim talep eder, sahip/yönetici onaylar.
-- Yönetim talep beklemeden de doğrudan izin girebilir (onaylı kaydedilir).
-- Onaylı izin aralığına yeni randevu verilemez; izinden önce verilmiş randevular
-- resepsiyonun iş kutusunda "yeni saat verilecek" olarak görünür.
-- Tarih/saatler klinik yerel saatidir: tüm gün izin için saat alanları boş kalır,
-- saatli izin (ör. 14:00–18:00) yalnızca tek gün için girilir.
-- =============================================================================

create type public.leave_status as enum ('bekliyor', 'onaylandi', 'reddedildi');

create table public.doctor_leaves (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null references public.clinics (id),
  member_id      uuid not null,
  first_day      date not null,
  last_day       date not null,
  starts         time,
  ends           time,
  reason         text not null check (reason in ('izin', 'kongre', 'hastalik', 'diger')),
  note           text check (char_length(note) <= 300),
  status         public.leave_status not null default 'bekliyor',
  decision_note  text check (char_length(decision_note) <= 300),
  requested_by   uuid not null,
  decided_by     uuid,
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, member_id) references public.clinic_members (clinic_id, id),
  foreign key (clinic_id, requested_by) references public.clinic_members (clinic_id, id),
  foreign key (clinic_id, decided_by) references public.clinic_members (clinic_id, id),
  check (last_day >= first_day and last_day - first_day <= 90),
  check ((starts is null) = (ends is null)),
  check (starts is null or (first_day = last_day and ends > starts))
);
create index doctor_leaves_clinic_day_idx on public.doctor_leaves (clinic_id, last_day);
create index doctor_leaves_member_idx on public.doctor_leaves (member_id, first_day);

alter table public.doctor_leaves enable row level security;

-- Onaylı izinleri randevu gören herkes görür; bekleyen/reddedilen talepleri yalnızca
-- talebin sahibi hekim ve yönetim görür. Yazma yalnızca fonksiyonlarla.
create policy doctor_leaves_select on public.doctor_leaves for select to authenticated
  using (
    clinic_id in (select private.clinics_with('randevu.oku'))
    and (
      status = 'onaylandi'
      or member_id = private.current_member(clinic_id)
      or private.has_permission(clinic_id, 'klinik.yonet')
    )
  );
grant select on public.doctor_leaves to authenticated;

-- İzin talebi (hekim kendisi için) ya da doğrudan izin (yönetim, herhangi bir hekim için).
create function public.request_doctor_leave(
  p_clinic uuid, p_member uuid, p_first date, p_last date,
  p_starts time, p_ends time, p_reason text, p_note text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me     uuid := private.current_member(p_clinic);
  v_admin  boolean := private.has_permission(p_clinic, 'klinik.yonet');
  v_id     uuid;
begin
  if v_me is null then
    raise exception 'Bu klinikte yetkiniz yok.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.member_roles r
     where r.clinic_id = p_clinic and r.member_id = p_member and r.role = 'hekim'
  ) then
    raise exception 'İzin yalnızca hekimler için girilir.' using errcode = '22023';
  end if;
  if not v_admin and p_member <> v_me then
    raise exception 'Yalnızca kendiniz için izin talep edebilirsiniz.' using errcode = '42501';
  end if;
  if p_last < p_first then
    raise exception 'Bitiş günü başlangıçtan önce olamaz.' using errcode = '22023';
  end if;
  if p_last - p_first > 90 then
    raise exception 'Tek seferde en fazla 90 günlük izin girilebilir.' using errcode = '22023';
  end if;
  if (p_starts is null) <> (p_ends is null)
     or (p_starts is not null and (p_first <> p_last or p_ends <= p_starts)) then
    raise exception 'Saatli izin tek gün için ve başlangıç bitişten önce olacak şekilde girilir.'
      using errcode = '22023';
  end if;
  if p_last < (now() at time zone (select timezone from public.clinics where id = p_clinic))::date then
    raise exception 'Geçmiş bir tarih için izin girilemez.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.doctor_leaves l
     where l.member_id = p_member and l.status <> 'reddedildi'
       and l.first_day <= p_last and l.last_day >= p_first
       and (l.starts is null or p_starts is null or (l.starts < p_ends and l.ends > p_starts))
  ) then
    raise exception 'Bu tarihlerde zaten bir izin ya da bekleyen talep var.' using errcode = '22023';
  end if;

  insert into public.doctor_leaves (clinic_id, member_id, first_day, last_day, starts, ends,
                                    reason, note, status, requested_by, decided_by, decided_at)
  values (p_clinic, p_member, p_first, p_last, p_starts, p_ends, p_reason,
          nullif(btrim(p_note), ''),
          case when v_admin then 'onaylandi'::public.leave_status else 'bekliyor' end,
          v_me,
          case when v_admin then v_me end,
          case when v_admin then now() end)
  returning id into v_id;
  return v_id;
end;
$$;

-- Yönetim talebi onaylar ya da (nedeniyle) reddeder.
create function public.decide_doctor_leave(p_leave uuid, p_approve boolean, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
  v_status public.leave_status;
begin
  select clinic_id, status into v_clinic, v_status from public.doctor_leaves where id = p_leave;
  if v_clinic is null or not private.has_permission(v_clinic, 'klinik.yonet') then
    raise exception 'İzin taleplerini yalnızca sahip ve yönetici yanıtlar.' using errcode = '42501';
  end if;
  if v_status <> 'bekliyor' then
    raise exception 'Bu talep zaten yanıtlanmış.' using errcode = '22023';
  end if;
  update public.doctor_leaves
     set status = case when p_approve then 'onaylandi'::public.leave_status else 'reddedildi' end,
         decision_note = nullif(btrim(p_note), ''),
         decided_by = private.current_member(v_clinic),
         decided_at = now()
   where id = p_leave;
end;
$$;

-- Silme: yönetim her izni siler (saatler yeniden randevuya açılır);
-- hekim yalnızca kendi bekleyen talebini geri çeker.
create function public.delete_doctor_leave(p_leave uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_l public.doctor_leaves;
begin
  select * into v_l from public.doctor_leaves where id = p_leave;
  if v_l.id is null then
    raise exception 'İzin bulunamadı.' using errcode = '22023';
  end if;
  if not private.has_permission(v_l.clinic_id, 'klinik.yonet')
     and not (v_l.status = 'bekliyor' and v_l.member_id = private.current_member(v_l.clinic_id)) then
    raise exception 'Bu izni silme yetkiniz yok.' using errcode = '42501';
  end if;
  delete from public.doctor_leaves where id = p_leave;
end;
$$;

revoke execute on function public.request_doctor_leave(uuid, uuid, date, date, time, time, text, text) from public, anon;
revoke execute on function public.decide_doctor_leave(uuid, boolean, text) from public, anon;
revoke execute on function public.delete_doctor_leave(uuid) from public, anon;
grant execute on function public.request_doctor_leave(uuid, uuid, date, date, time, time, text, text) to authenticated;
grant execute on function public.decide_doctor_leave(uuid, boolean, text) to authenticated;
grant execute on function public.delete_doctor_leave(uuid) to authenticated;

-- Onaylı izne denk gelen yeni randevu (ya da saati/hekimi değişen randevu) kaydedilemez.
create function private.appointments_check_leave()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_tz    text;
  v_s     timestamp;
  v_e     timestamp;
begin
  if new.status in ('iptal', 'gelmedi') then return new; end if;
  if tg_op = 'UPDATE' and new.starts_at = old.starts_at and new.ends_at = old.ends_at
     and new.doctor_member_id = old.doctor_member_id then
    return new;
  end if;
  select timezone into v_tz from public.clinics where id = new.clinic_id;
  v_s := new.starts_at at time zone v_tz;
  v_e := new.ends_at at time zone v_tz;
  if exists (
    select 1 from public.doctor_leaves l
     where l.member_id = new.doctor_member_id and l.status = 'onaylandi'
       and l.first_day <= v_e::date and l.last_day >= v_s::date
       and (l.starts is null
            or (v_s < l.first_day + l.ends and v_e > l.first_day + l.starts))
  ) then
    raise exception 'Hekim bu saatte izinli; başka bir saat ya da hekim seçin.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger appointments_check_leave
  before insert or update of starts_at, ends_at, doctor_member_id on public.appointments
  for each row execute function private.appointments_check_leave();
