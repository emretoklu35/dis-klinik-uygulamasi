-- =============================================================================
-- Bildirimler (uygulama içi)
--   Her kişiye kendi işiyle ilgili olaylar düşer; işi yapan kişinin kendisine düşmez.
--   * Hekim: hastası geldi, randevusu eklendi / taşındı / aktarıldı / iptal edildi
--   * Resepsiyon ve asistan: hekim hastayı çağırıyor, hekim onam istiyor
--   * Herkes: kendisine görev atandı, izin talebinin yanıtı
--   * Yönetim (klinik.yonet): yeni izin talebi
--   Bildirimler tetikleyicilerle yazılır; kişi yalnızca kendi bildirimlerini görür ve
--   okundu işaretler. Telefon bildirimi (push) sonraki adım.
-- =============================================================================

create table public.notifications (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null,
  member_id      uuid not null,
  kind           text not null check (kind in ('geldi', 'randevu_yeni', 'randevu_degisti', 'randevu_iptal',
                                               'cagri', 'onam', 'gorev', 'izin_talep', 'izin_yanit')),
  title          text not null,
  body           text not null,
  patient_id     uuid,
  appointment_id uuid,
  task_id        uuid,
  leave_id       uuid,
  created_at     timestamptz not null default now(),
  read_at        timestamptz,
  foreign key (clinic_id, member_id) references public.clinic_members (clinic_id, id)
);
create index notifications_member_idx on public.notifications (member_id, created_at desc);
alter table public.notifications enable row level security;
grant select on public.notifications to authenticated;
create policy "kendi bildirimlerim" on public.notifications for select to authenticated
  using (member_id in (select id from public.clinic_members where user_id = auth.uid()));

-- Okundu işaretleme (p_ids boşsa hepsi)
create function public.mark_notifications_read(p_ids uuid[])
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications n
     set read_at = now()
   where n.read_at is null
     and n.member_id in (select id from public.clinic_members where user_id = auth.uid())
     and (p_ids is null or n.id = any (p_ids))
$$;

-- ---- Yardımcılar ---------------------------------------------------------------

-- Bildirim yazar: alıcılardan işi yapan kişi, pasif üyeler ve Mesai Ekranı tableti çıkarılır
create function private.notify(p_clinic uuid, p_members uuid[], p_kind text, p_title text, p_body text,
                               p_patient uuid default null, p_appointment uuid default null,
                               p_task uuid default null, p_leave uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := private.current_member(p_clinic);
begin
  if p_members is null then return; end if;
  insert into public.notifications (clinic_id, member_id, kind, title, body, patient_id, appointment_id, task_id, leave_id)
  select p_clinic, m.id, p_kind, p_title, p_body, p_patient, p_appointment, p_task, p_leave
    from public.clinic_members m
   where m.clinic_id = p_clinic
     and m.id = any (p_members)
     and m.status = 'aktif'
     and m.id is distinct from v_actor
     and not exists (select 1 from public.member_roles r where r.member_id = m.id and r.role = 'ekran');
end;
$$;

create function private.members_with_roles(p_clinic uuid, p_roles public.clinic_role[])
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(distinct r.member_id), '{}')
    from public.member_roles r where r.clinic_id = p_clinic and r.role = any (p_roles)
$$;

create function private.members_with_permission(p_clinic uuid, p_perm text)
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(distinct r.member_id), '{}')
    from public.member_roles r
    join public.role_permissions rp on rp.role = r.role and rp.permission = p_perm
   where r.clinic_id = p_clinic
$$;

-- Klinik saatine göre "07.12 10:00"
create function private.clinic_time(p_clinic uuid, p_ts timestamptz)
returns text
language sql stable security definer set search_path = ''
as $$
  select to_char(p_ts at time zone c.timezone, 'DD.MM HH24:MI') from public.clinics c where c.id = p_clinic
$$;

create function private.patient_name(p_patient uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select first_name || ' ' || last_name from public.patients where id = p_patient), 'Yeni hasta')
$$;

create function private.member_display(p_member uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select display_name from public.clinic_members where id = p_member), 'Sistem')
$$;

-- ---- Randevular ----------------------------------------------------------------
create function private.appointments_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := private.patient_name(new.patient_id);
begin
  if tg_op = 'INSERT' then
    if new.status not in ('iptal', 'gelmedi') then
      perform private.notify(new.clinic_id, array[new.doctor_member_id], 'randevu_yeni', 'Yeni randevu',
        v_name || ' · ' || private.clinic_time(new.clinic_id, new.starts_at), new.patient_id, new.id);
    end if;
    return null;
  end if;

  -- Hasta geldi → hekimine
  if old.arrived_at is null and new.arrived_at is not null then
    perform private.notify(new.clinic_id, array[new.doctor_member_id], 'geldi', 'Hastanız klinikte',
      v_name || ' kliniğe geldi · randevu ' || to_char(new.starts_at at time zone
        (select timezone from public.clinics where id = new.clinic_id), 'HH24:MI'),
      new.patient_id, new.id);
  end if;

  -- Hekim hastayı çağırdı → resepsiyon ve asistan
  if old.called_at is null and new.called_at is not null then
    perform private.notify(new.clinic_id,
      private.members_with_roles(new.clinic_id, '{resepsiyonist,asistan}'), 'cagri', 'Hasta çağrılıyor',
      private.member_display(new.doctor_member_id) || ' → ' || v_name ||
        coalesce(' · ' || (select name from public.chairs where id = new.chair_id), ''),
      new.patient_id, new.id);
  end if;

  -- İptal → hekime
  if new.status = 'iptal' and old.status <> 'iptal' then
    perform private.notify(new.clinic_id, array[new.doctor_member_id], 'randevu_iptal', 'Randevu iptal edildi',
      v_name || ' · ' || private.clinic_time(new.clinic_id, new.starts_at), new.patient_id, new.id);
    return null;
  end if;

  if new.status in ('iptal', 'gelmedi') then return null; end if;

  -- Başka hekime aktarıldı
  if new.doctor_member_id is distinct from old.doctor_member_id then
    perform private.notify(new.clinic_id, array[new.doctor_member_id], 'randevu_yeni', 'Size randevu aktarıldı',
      v_name || ' · ' || private.clinic_time(new.clinic_id, new.starts_at), new.patient_id, new.id);
    perform private.notify(new.clinic_id, array[old.doctor_member_id], 'randevu_degisti',
      'Randevu başka hekime aktarıldı',
      v_name || ' · ' || private.clinic_time(new.clinic_id, old.starts_at) || ' → ' ||
        private.member_display(new.doctor_member_id), new.patient_id, new.id);
  elsif new.starts_at is distinct from old.starts_at then
    perform private.notify(new.clinic_id, array[new.doctor_member_id], 'randevu_degisti', 'Randevu saati değişti',
      v_name || ' · ' || private.clinic_time(new.clinic_id, old.starts_at) || ' → ' ||
        private.clinic_time(new.clinic_id, new.starts_at), new.patient_id, new.id);
  end if;
  return null;
end;
$$;
create trigger appointments_notify
  after insert or update of arrived_at, called_at, status, starts_at, doctor_member_id on public.appointments
  for each row execute function private.appointments_notify();

-- ---- Görevler ------------------------------------------------------------------
create function private.tasks_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.assignee_member_id is null or new.done_at is not null then return null; end if;
  if tg_op = 'UPDATE' and new.assignee_member_id is not distinct from old.assignee_member_id then
    return null;
  end if;
  perform private.notify(new.clinic_id, array[new.assignee_member_id], 'gorev', 'Size görev atandı',
    private.member_display(coalesce(new.assigned_by, private.current_member(new.clinic_id))) || ': ' || new.title ||
      coalesce(' · ' || case when new.patient_id is not null then private.patient_name(new.patient_id) end, ''),
    new.patient_id, null, new.id);
  return null;
end;
$$;
create trigger tasks_notify
  after insert or update of assignee_member_id on public.tasks
  for each row execute function private.tasks_notify();

-- ---- İzinler -------------------------------------------------------------------
create function private.leaves_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_range text := to_char(new.first_day, 'DD.MM') ||
                  case when new.last_day <> new.first_day then '–' || to_char(new.last_day, 'DD.MM') else '' end;
begin
  if tg_op = 'INSERT' and new.status = 'bekliyor' then
    perform private.notify(new.clinic_id, private.members_with_permission(new.clinic_id, 'klinik.yonet'),
      'izin_talep', 'Yeni izin talebi', private.member_display(new.member_id) || ' · ' || v_range,
      null, null, null, new.id);
  elsif tg_op = 'UPDATE' and old.status = 'bekliyor' and new.status <> 'bekliyor' then
    perform private.notify(new.clinic_id, array[new.member_id], 'izin_yanit',
      case when new.status = 'onaylandi' then 'İzin talebiniz onaylandı' else 'İzin talebiniz reddedildi' end,
      v_range || coalesce(' · ' || nullif(trim(new.decision_note), ''), ''),
      null, null, null, new.id);
  end if;
  return null;
end;
$$;
create trigger staff_leaves_notify
  after insert or update of status on public.staff_leaves
  for each row execute function private.leaves_notify();

-- ---- Onam isteği ---------------------------------------------------------------
create function private.consent_overrides_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.reason = 'bekle' then
    perform private.notify(new.clinic_id,
      private.members_with_roles(new.clinic_id, '{resepsiyonist,asistan}'), 'onam', 'Onam isteniyor',
      private.member_display(new.created_by) || ': ' || private.patient_name(new.patient_id) ||
        ' için imzalı tedavi onamı alınmalı',
      new.patient_id, new.appointment_id);
  end if;
  return null;
end;
$$;
create trigger consent_overrides_notify
  after insert on public.consent_overrides
  for each row execute function private.consent_overrides_notify();

revoke execute on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
revoke execute on all functions in schema private from public, anon;
