-- =============================================================================
-- Anamnez: resepsiyon/asistan girer, hekim onaylar.
--
--   Sağlık bilgisi (alerji, kronik hastalık, ilaç, anamnez yanıtları)
--     görür : hekim, asistan, resepsiyon, sahip, yönetici   (saglik.detay.oku)
--     girer : hekim, asistan, resepsiyon                    (saglik.detay.yaz)
--     onaylar: hekim                                         (saglik.onay)
--   Hekim dışında biri girerse kayıt "onay bekliyor" olur ve hastanın hekimine
--   "Anamnezi doğrula" görevi düşer. Uyarılar (alerji vb.) beklemeden çalışır.
--
--   Klinik not hekime özeldir: ayrı tabloya taşındı (saglik.not.oku / saglik.not.yaz).
-- =============================================================================

insert into public.role_permissions (role, permission) values
  ('asistan', 'saglik.detay.oku'), ('asistan', 'saglik.detay.yaz'),
  ('resepsiyonist', 'saglik.detay.oku'), ('resepsiyonist', 'saglik.detay.yaz'),
  ('sahip', 'saglik.detay.oku'), ('yonetici', 'saglik.detay.oku'),
  ('hekim', 'saglik.onay'),
  ('hekim', 'saglik.not.oku'), ('hekim', 'saglik.not.yaz')
on conflict do nothing;

-- 1) Klinik not: yalnızca hekim ------------------------------------------------------
create table public.patient_medical_notes (
  patient_id  uuid primary key,
  clinic_id   uuid not null,
  note        text not null check (length(note) <= 4000),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users (id) default auth.uid(),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id)
);
alter table public.patient_medical_notes enable row level security;
grant select, delete on public.patient_medical_notes to authenticated;
grant insert (patient_id, clinic_id, note), update (note) on public.patient_medical_notes to authenticated;
create policy "klinik not okuma" on public.patient_medical_notes for select to authenticated
  using (clinic_id in (select private.clinics_with('saglik.not.oku')));
create policy "klinik not ekleme" on public.patient_medical_notes for insert to authenticated
  with check (clinic_id in (select private.clinics_with('saglik.not.yaz')));
create policy "klinik not guncelleme" on public.patient_medical_notes for update to authenticated
  using (clinic_id in (select private.clinics_with('saglik.not.yaz')))
  with check (clinic_id in (select private.clinics_with('saglik.not.yaz')));
create policy "klinik not silme" on public.patient_medical_notes for delete to authenticated
  using (clinic_id in (select private.clinics_with('saglik.not.yaz')));
create trigger patient_medical_notes_touch before update on public.patient_medical_notes
  for each row execute function private.touch_updated_at();

insert into public.patient_medical_notes (patient_id, clinic_id, note, updated_at)
select patient_id, clinic_id, clinical_notes, updated_at
  from public.patient_medical
 where length(trim(coalesce(clinical_notes, ''))) > 0;

alter table public.patient_medical drop column clinical_notes;

-- 2) Anamnez yanıtları ve onay ----------------------------------------------------------
alter table public.patient_medical
  add column anamnesis   jsonb not null default '{}'::jsonb check (jsonb_typeof(anamnesis) = 'object'),
  add column status      text not null default 'onayli' check (status in ('onayli', 'onay_bekliyor')),
  add column entered_by  uuid,
  add column entered_at  timestamptz,
  add column approved_by uuid,
  add column approved_at timestamptz,
  add foreign key (clinic_id, entered_by) references public.clinic_members (clinic_id, id),
  add foreign key (clinic_id, approved_by) references public.clinic_members (clinic_id, id);

grant insert (anamnesis), update (anamnesis) on public.patient_medical to authenticated;

-- Hastanın hekimi: yaklaşan randevu > son randevu > uygulanan plan > ilk hekim
create function private.patient_doctor(p_patient uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select a.doctor_member_id from public.appointments a
      where a.patient_id = p_patient and a.starts_at >= now() and a.status <> 'iptal'
      order by a.starts_at limit 1),
    (select a.doctor_member_id from public.appointments a
      where a.patient_id = p_patient and a.starts_at < now() and a.status <> 'iptal'
      order by a.starts_at desc limit 1),
    (select p.doctor_member_id from public.treatment_plans p
      where p.patient_id = p_patient order by p.is_active desc, p.created_at desc limit 1),
    (select m.id from public.clinic_members m join public.patients pt on pt.clinic_id = m.clinic_id
      where pt.id = p_patient and m.status = 'aktif' and private.member_has_role(m.id, 'hekim')
      order by m.created_at limit 1)
  )
$$;

create function private.medical_review()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_me     uuid;
  v_doctor uuid;
begin
  if coalesce(current_setting('dentumi.medical_approve', true), '') = 'on' then
    return new;
  end if;
  v_me := private.current_member(new.clinic_id);
  if v_me is null then
    return new; -- seed / servis
  end if;
  if tg_op = 'UPDATE'
     and (new.allergies, new.conditions, new.anamnesis) is not distinct from (old.allergies, old.conditions, old.anamnesis) then
    return new;
  end if;

  new.entered_by := v_me;
  new.entered_at := now();
  if private.has_permission(new.clinic_id, 'saglik.onay') then
    new.status := 'onayli';
    new.approved_by := v_me;
    new.approved_at := now();
    return new;
  end if;

  new.status := 'onay_bekliyor';
  new.approved_by := null;
  new.approved_at := null;

  v_doctor := private.patient_doctor(new.patient_id);
  if not exists (select 1 from public.tasks t
                  where t.patient_id = new.patient_id and t.source = 'sistem'
                    and t.title = 'Anamnezi doğrula' and t.done_at is null) then
    perform set_config('dentumi.system_task', 'on', true);
    insert into public.tasks (clinic_id, title, due_date, priority, assignee_member_id, assigned_by, patient_id, note, source)
    values (new.clinic_id, 'Anamnezi doğrula', (now() at time zone 'Europe/Istanbul')::date, 'yuksek',
            v_doctor, v_me, new.patient_id,
            'Sağlık bilgilerini ' || private.member_name(new.clinic_id)
              || ' girdi. Formla karşılaştırıp hastanın sayfasından onaylayın.',
            'sistem');
    perform set_config('dentumi.system_task', 'off', true);
  end if;
  return new;
end;
$$;
create trigger patient_medical_review before insert or update on public.patient_medical
  for each row execute function private.medical_review();

-- Hekim onayı: kaydı onaylar ve açık "Anamnezi doğrula" görevlerini kapatır
create function public.approve_medical(p_patient uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
  v_me     uuid;
begin
  select clinic_id into v_clinic from public.patient_medical where patient_id = p_patient;
  if v_clinic is null then raise exception 'Sağlık kaydı bulunamadı.' using errcode = 'P0002'; end if;
  if not private.has_permission(v_clinic, 'saglik.onay') then
    raise exception 'Sağlık bilgilerini yalnızca hekim onaylayabilir.' using errcode = '42501';
  end if;
  v_me := private.current_member(v_clinic);
  perform set_config('dentumi.medical_approve', 'on', true);
  update public.patient_medical
     set status = 'onayli', approved_by = v_me, approved_at = now()
   where patient_id = p_patient;
  perform set_config('dentumi.medical_approve', 'off', true);

  perform set_config('dentumi.system_task', 'on', true);
  update public.tasks
     set done_at = now(), done_by_member = v_me
   where patient_id = p_patient and source = 'sistem' and title = 'Anamnezi doğrula' and done_at is null;
  perform set_config('dentumi.system_task', 'off', true);
end;
$$;

revoke execute on function public.approve_medical(uuid) from public, anon;
grant execute on function public.approve_medical(uuid) to authenticated;
revoke execute on all functions in schema private from public, anon;
