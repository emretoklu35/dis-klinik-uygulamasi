-- =============================================================================
-- Bildirim tercihleri: her kişi kendisine düşen bildirim türlerini tek tek kapatabilir.
--   * Kapatılan tür o kişiye hiç yazılmaz (sonradan açınca eskiler gelmez).
--   * Kişi yalnızca kendi tercihini görür ve değiştirir; yönetim başkasınınkini değiştirmez.
-- =============================================================================

create table public.notification_mutes (
  member_id  uuid primary key references public.clinic_members (id) on delete cascade,
  clinic_id  uuid not null,
  kinds      text[] not null default '{}',
  updated_at timestamptz not null default now(),
  foreign key (clinic_id, member_id) references public.clinic_members (clinic_id, id)
);
alter table public.notification_mutes enable row level security;
grant select on public.notification_mutes to authenticated;
create policy "kendi tercihim" on public.notification_mutes for select to authenticated
  using (member_id = private.current_member(clinic_id));

create function public.set_notification_mutes(p_clinic uuid, p_kinds text[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_member(p_clinic);
begin
  if v_me is null then
    raise exception 'Bu klinikte üyeliğiniz yok.' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(coalesce(p_kinds, '{}')) k
              where k not in ('geldi', 'randevu_yeni', 'randevu_degisti', 'randevu_iptal',
                              'cagri', 'onam', 'gorev', 'izin_talep', 'izin_yanit')) then
    raise exception 'Geçersiz bildirim türü.' using errcode = '22023';
  end if;
  insert into public.notification_mutes (member_id, clinic_id, kinds, updated_at)
  values (v_me, p_clinic, array(select distinct unnest(coalesce(p_kinds, '{}'))), now())
  on conflict (member_id) do update set kinds = excluded.kinds, updated_at = now();
end;
$$;

revoke execute on function public.set_notification_mutes(uuid, text[]) from public, anon;
grant execute on function public.set_notification_mutes(uuid, text[]) to authenticated;

-- Bildirim yazarken kişinin kapattığı türleri atla
create or replace function private.notify(p_clinic uuid, p_members uuid[], p_kind text, p_title text, p_body text,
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
     and not exists (select 1 from public.member_roles r where r.member_id = m.id and r.role = 'ekran')
     and not exists (select 1 from public.notification_mutes nm
                      where nm.member_id = m.id and p_kind = any (nm.kinds));
end;
$$;
