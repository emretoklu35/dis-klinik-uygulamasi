-- =============================================================================
-- Anamnez teyidi
--   * Her gelişte sözlü teyit ("sağlığınızda değişiklik var mı?") kayda geçer (health_checks).
--   * Son yazılı form tarihi (patient_medical.last_form_at) anamnez formu yüklenince güncellenir;
--     klinik ayarındaki süre (6 ya da 12 ay) dolunca "yenileme zamanı" uyarısı çıkar.
--   * Büyük işlemlerde (ayarlanabilir) hekim seansı kapatırken "bugün teyit edildi mi?" kontrolü.
-- =============================================================================

alter table public.clinics
  add column anamnez_valid_months smallint not null default 12 check (anamnez_valid_months in (6, 12)),
  add column anamnez_ask_each     boolean not null default true,
  add column anamnez_major_check  boolean not null default true,
  add column anamnez_block        boolean not null default false,
  add column anamnez_major_kinds  public.treatment_kind[] not null default '{implant,cekim,cerrahi}';

alter table public.patient_medical add column last_form_at date;

-- Mevcut anamnez belgelerinden son form tarihi
update public.patient_medical m
   set last_form_at = d.last
  from (select patient_id, max(signed_on) as last from public.patient_documents
         where kind = 'anamnez' and voided_at is null group by patient_id) d
 where d.patient_id = m.patient_id;

-- Sözlü teyit kayıtları (silinemez)
create table public.health_checks (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null,
  patient_id     uuid not null,
  appointment_id uuid,
  changed        boolean not null,
  source         text not null check (source in ('geldi', 'yenileme', 'hekim')),
  note           text check (note is null or length(note) <= 500),
  created_by     uuid not null,
  created_at     timestamptz not null default now(),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id),
  foreign key (clinic_id, created_by) references public.clinic_members (clinic_id, id)
);
create index health_checks_patient_idx on public.health_checks (patient_id, created_at desc);
alter table public.health_checks enable row level security;
grant select on public.health_checks to authenticated;
create policy "saglik teyidi okuma" on public.health_checks for select to authenticated
  using (clinic_id in (select private.clinics_with('saglik.detay.oku')));

create function public.record_health_check(p_patient uuid, p_appointment uuid, p_changed boolean,
                                           p_source text, p_note text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
  v_id     uuid;
begin
  select clinic_id into v_clinic from public.patients where id = p_patient;
  if v_clinic is null then raise exception 'Hasta bulunamadı.' using errcode = 'P0002'; end if;
  if not private.has_permission(v_clinic, 'saglik.detay.yaz') then
    raise exception 'Sağlık teyidi kaydetme yetkiniz yok.' using errcode = '42501';
  end if;
  -- Aynı randevuda aynı "değişiklik yok" teyidi ikinci kez yazılmaz (çift dokunuş).
  if not p_changed and p_appointment is not null then
    select id into v_id from public.health_checks
     where appointment_id = p_appointment and source = p_source and not changed
     limit 1;
    if v_id is not null then return v_id; end if;
  end if;
  insert into public.health_checks (clinic_id, patient_id, appointment_id, changed, source, note, created_by)
  values (v_clinic, p_patient, p_appointment, p_changed, p_source, nullif(trim(p_note), ''),
          private.current_member(v_clinic))
  returning id into v_id;
  return v_id;
end;
$$;

-- Anamnez ayarları (yönetim)
create function public.set_anamnez_settings(p_clinic uuid, p_months smallint, p_ask_each boolean,
                                            p_major_check boolean, p_block boolean,
                                            p_kinds public.treatment_kind[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if private.task_level(private.current_member(p_clinic)) <> 1 then
    raise exception 'Anamnez ayarlarını yalnızca yönetim değiştirir.' using errcode = '42501';
  end if;
  update public.clinics
     set anamnez_valid_months = p_months, anamnez_ask_each = p_ask_each,
         anamnez_major_check = p_major_check, anamnez_block = p_block,
         anamnez_major_kinds = coalesce(p_kinds, '{}')
   where id = p_clinic;
end;
$$;

create or replace function public.add_patient_document(
  p_clinic uuid, p_patient uuid, p_document uuid, p_kind text, p_signed_on date,
  p_title text, p_note text, p_paths text[]
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me     uuid := private.current_member(p_clinic);
  v_prefix text := p_clinic || '/' || p_patient || '/' || p_kind || '/' || p_document || '/';
  v_path   text;
  v_tz     text;
begin
  if v_me is null or not private.can_upload_document(p_clinic, p_kind) then
    raise exception 'Bu belge türünü yükleme yetkiniz yok.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.patients where id = p_patient and clinic_id = p_clinic) then
    raise exception 'Hasta bulunamadı.' using errcode = 'P0002';
  end if;
  select timezone into v_tz from public.clinics where id = p_clinic;
  if p_signed_on > (now() at time zone v_tz)::date then
    raise exception 'İmza tarihi ileri bir gün olamaz.' using errcode = '23514';
  end if;
  if p_paths is null or cardinality(p_paths) = 0 then
    raise exception 'En az bir sayfa yükleyin.' using errcode = '23514';
  end if;
  foreach v_path in array p_paths loop
    if left(v_path, length(v_prefix)) <> v_prefix
       or not exists (select 1 from storage.objects o where o.bucket_id = 'belgeler' and o.name = v_path) then
      raise exception 'Belge dosyası bulunamadı.' using errcode = '23514';
    end if;
  end loop;

  insert into public.patient_documents (id, clinic_id, patient_id, kind, title, note, signed_on, paths, uploaded_by)
  values (p_document, p_clinic, p_patient, p_kind, nullif(trim(p_title), ''), nullif(trim(p_note), ''),
          p_signed_on, p_paths, v_me);

  -- Anamnez formu: son yazılı form tarihi (yıllık yenileme bundan sayılır)
  if p_kind = 'anamnez' then
    perform set_config('dentumi.medical_approve', 'on', true);
    insert into public.patient_medical (patient_id, clinic_id, last_form_at)
    values (p_patient, p_clinic, p_signed_on)
    on conflict (patient_id) do update
       set last_form_at = greatest(coalesce(public.patient_medical.last_form_at, excluded.last_form_at), excluded.last_form_at);
    perform set_config('dentumi.medical_approve', 'off', true);
  end if;

  if p_kind = 'kvkk' then
    update public.patients
       set kvkk_signed_at = (p_signed_on + time '12:00') at time zone v_tz
     where id = p_patient and kvkk_signed_at is null;
  end if;
  return p_document;
end;
$$;

revoke execute on function public.record_health_check(uuid, uuid, boolean, text, text),
  public.set_anamnez_settings(uuid, smallint, boolean, boolean, boolean, public.treatment_kind[]) from public, anon;
grant execute on function public.record_health_check(uuid, uuid, boolean, text, text),
  public.set_anamnez_settings(uuid, smallint, boolean, boolean, boolean, public.treatment_kind[]) to authenticated;
revoke execute on all functions in schema private from public, anon;
