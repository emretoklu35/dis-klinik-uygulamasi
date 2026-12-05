-- =============================================================================
-- Tedavi onamı ↔ işlem
--   * Klinik hangi işlem türlerinin imzalı onam istediğini seçer (varsayılan: implant,
--     çekim, cerrahi). Onam, uygulanan tedavi planı boyunca geçerlidir.
--   * Tedavi onamı yüklenirken hangi plan işlemleri için olduğu seçilir (consent_links).
--   * Onamı eksik plan işlemi olan hastalar Onay ve Hatırlatmalar'da listelenir
--     (belge yükleyebilenler: asistan, resepsiyon, yönetim).
--   * Hasta koltuğa alınırken (ya da hekim çağırırken) onam yoksa uyarı çıkar. Engellemez:
--     "onam alınsın" (bekle) ya da gerekçeyle devam (sonra / acil) kayda geçer.
-- =============================================================================

alter table public.clinics
  add column consent_check boolean not null default true,
  add column consent_kinds public.treatment_kind[] not null default '{implant,cekim,cerrahi}';

-- Onam formu ↔ plan işlemi (form geçersiz sayılırsa bağ da sayılmaz)
create table public.consent_links (
  document_id  uuid not null references public.patient_documents (id),
  treatment_id uuid not null references public.treatments (id) on delete cascade,
  clinic_id    uuid not null references public.clinics (id),
  created_at   timestamptz not null default now(),
  primary key (document_id, treatment_id)
);
create index consent_links_treatment_idx on public.consent_links (treatment_id);
alter table public.consent_links enable row level security;
grant select on public.consent_links to authenticated;
create policy "onam bagi okuma" on public.consent_links for select to authenticated
  using (clinic_id in (select private.clinics_with('belge.oku'))
         or clinic_id in (select private.clinics_with('tedavi.oku')));

-- Onam yokken verilen karar (silinmez)
create table public.consent_overrides (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null,
  patient_id     uuid not null,
  appointment_id uuid not null references public.appointments (id),
  treatment_ids  uuid[] not null,
  reason         text not null check (reason in ('bekle', 'sonra', 'acil')),
  created_by     uuid not null,
  created_at     timestamptz not null default now(),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id),
  foreign key (clinic_id, created_by) references public.clinic_members (clinic_id, id)
);
create index consent_overrides_patient_idx on public.consent_overrides (patient_id, created_at desc);
create index consent_overrides_appt_idx on public.consent_overrides (appointment_id);
alter table public.consent_overrides enable row level security;
grant select on public.consent_overrides to authenticated;
create policy "onam karari okuma" on public.consent_overrides for select to authenticated
  using (clinic_id in (select private.clinics_with('hasta.akis')));

-- Onamı eksik plan işlemleri: uygulanan plan, tamamlanmamış, türü onam istiyor, geçerli bağ yok
create function private.consent_missing_treatments(p_clinic uuid)
returns table (treatment_id uuid, patient_id uuid, procedure text, tooth text, kind public.treatment_kind)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.patient_id, t.procedure, t.tooth, t.kind
    from public.treatments t
    join public.treatment_plans p on p.id = t.plan_id and p.is_active
    join public.clinics c on c.id = t.clinic_id
    join public.patients pa on pa.id = t.patient_id and pa.archived_at is null
   where t.clinic_id = p_clinic
     and c.consent_check
     and t.status <> 'tamamlandi'
     and t.kind = any (c.consent_kinds)
     and not exists (
       select 1 from public.consent_links l
         join public.patient_documents d on d.id = l.document_id and d.voided_at is null
        where l.treatment_id = t.id)
$$;

-- Onay ve Hatırlatmalar: onamı eksik hastalar (yaklaşan randevusu olan ve hekimi bekleyen önce)
create function public.consent_inbox(p_clinic uuid)
returns table (patient_id uuid, patient_name text, items text, next_start timestamptz,
               waiting boolean, proceeded boolean)
language sql stable security definer set search_path = ''
as $$
  with m as (
    select * from private.consent_missing_treatments(p_clinic)
     where private.can_upload_document(p_clinic, 'tedavi_onam')
  ), g as (
    select m.patient_id,
           string_agg(m.procedure || coalesce(' · ' || m.tooth, ''), ', ' order by m.procedure) as items,
           array_agg(m.treatment_id) as ids
      from m group by m.patient_id
  )
  select g.patient_id,
         pa.first_name || ' ' || pa.last_name,
         g.items,
         (select min(a.starts_at) from public.appointments a
           where a.patient_id = g.patient_id and a.starts_at >= now() - interval '12 hours'
             and a.status not in ('iptal', 'gelmedi') and a.checked_out_at is null),
         exists (select 1 from public.consent_overrides o
                  where o.patient_id = g.patient_id and o.reason = 'bekle'
                    and o.created_at > now() - interval '12 hours' and o.treatment_ids && g.ids
                    -- Hekim sonradan gerekçeyle devam ettiyse artık beklemiyor
                    and not exists (select 1 from public.consent_overrides o2
                                     where o2.appointment_id = o.appointment_id
                                       and o2.reason in ('sonra', 'acil')
                                       and o2.created_at >= o.created_at)),
         exists (select 1 from public.consent_overrides o
                  where o.patient_id = g.patient_id and o.reason in ('sonra', 'acil')
                    and o.treatment_ids && g.ids)
    from g join public.patients pa on pa.id = g.patient_id
   order by 5 desc, 4 nulls last, 2
$$;

-- Bu randevuda onamı eksik işlemler (koltuğa alma / çağırma öncesi)
create function public.appointment_consent_missing(p_appointment uuid)
returns table (treatment_id uuid, procedure text, tooth text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_clinic  uuid;
  v_patient uuid;
  v_visit   public.visit_type;
  v_proc    text;
  v_tooth   text;
  v_kind    public.treatment_kind;
begin
  select a.clinic_id, a.patient_id, a.visit_type, ac.procedure, ac.tooth
    into v_clinic, v_patient, v_visit, v_proc, v_tooth
    from public.appointments a
    left join public.appointment_clinical ac on ac.appointment_id = a.id
   where a.id = p_appointment;
  if v_clinic is null or v_patient is null or not private.has_permission(v_clinic, 'hasta.akis') then
    return;
  end if;
  -- Bu randevu için gerekçeyle devam edildiyse yeniden sorulmaz
  if exists (select 1 from public.consent_overrides
              where appointment_id = p_appointment and reason in ('sonra', 'acil')) then
    return;
  end if;
  v_kind := case when nullif(trim(v_proc), '') is not null
                 then private.guess_treatment_kind(v_proc) end;
  return query
    select m.treatment_id, m.procedure, m.tooth
      from private.consent_missing_treatments(v_clinic) m
     where m.patient_id = v_patient
       and (
         -- Randevuda işlem yazılıysa: o türdeki (ve diş yazılıysa o dişteki) plan işlemleri
         (v_kind is not null and m.kind = v_kind
           and (nullif(trim(v_tooth), '') is null or m.tooth is null
                or string_to_array(replace(m.tooth, ' ', ''), ',')
                   && string_to_array(replace(v_tooth, ' ', ''), ',')))
         -- İşlem yazılmamış tedavi randevusu: onamı eksik tüm plan işlemleri
         or (v_kind is null and v_visit = 'tedavi'));
end;
$$;

create function public.record_consent_override(p_appointment uuid, p_reason text, p_treatments uuid[])
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic  uuid;
  v_patient uuid;
  v_id      uuid;
begin
  select clinic_id, patient_id into v_clinic, v_patient from public.appointments where id = p_appointment;
  if v_clinic is null or v_patient is null then
    raise exception 'Randevu bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_clinic, 'hasta.akis') then
    raise exception 'Bu işlem için yetkiniz yok.' using errcode = '42501';
  end if;
  if p_reason not in ('bekle', 'sonra', 'acil') then
    raise exception 'Geçersiz gerekçe.' using errcode = '23514';
  end if;
  if p_treatments is null or cardinality(p_treatments) = 0 then
    raise exception 'İşlem seçilmedi.' using errcode = '23514';
  end if;
  insert into public.consent_overrides (clinic_id, patient_id, appointment_id, treatment_ids, reason, created_by)
  values (v_clinic, v_patient, p_appointment, p_treatments, p_reason, private.current_member(v_clinic))
  returning id into v_id;
  return v_id;
end;
$$;

-- Belge yükleme penceresi: bu hastanın onam isteyen plan işlemleri (onamlı olanlar da işaretli)
create function public.consent_candidates(p_patient uuid)
returns table (treatment_id uuid, procedure text, tooth text, kind public.treatment_kind,
               covered boolean, next_start timestamptz)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.procedure, t.tooth, t.kind,
         exists (select 1 from public.consent_links l
                   join public.patient_documents d on d.id = l.document_id and d.voided_at is null
                  where l.treatment_id = t.id),
         (select min(a.starts_at) from public.appointments a
           where a.patient_id = t.patient_id and a.starts_at >= now() - interval '12 hours'
             and a.status not in ('iptal', 'gelmedi') and a.checked_out_at is null)
    from public.treatments t
    join public.treatment_plans p on p.id = t.plan_id and p.is_active
    join public.clinics c on c.id = t.clinic_id
   where t.patient_id = p_patient
     and private.can_upload_document(t.clinic_id, 'tedavi_onam')
     and t.status <> 'tamamlandi'
     and t.kind = any (c.consent_kinds)
   order by t.created_at
$$;

-- Onam ayarları (yönetim)
create function public.set_consent_settings(p_clinic uuid, p_check boolean, p_kinds public.treatment_kind[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if private.task_level(private.current_member(p_clinic)) <> 1 then
    raise exception 'Onam kurallarını yalnızca yönetim değiştirir.' using errcode = '42501';
  end if;
  update public.clinics
     set consent_check = p_check, consent_kinds = coalesce(p_kinds, '{}')
   where id = p_clinic;
end;
$$;

-- Belge yükleme: tedavi onamında hangi işlemler için olduğu (p_treatments)
drop function public.add_patient_document(uuid, uuid, uuid, text, date, text, text, text[]);
create function public.add_patient_document(
  p_clinic uuid, p_patient uuid, p_document uuid, p_kind text, p_signed_on date,
  p_title text, p_note text, p_paths text[], p_treatments uuid[] default null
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

  -- Tedavi onamı: seçilen plan işlemlerine bağlanır (yalnızca bu hastanın işlemleri)
  if p_kind = 'tedavi_onam' and p_treatments is not null then
    insert into public.consent_links (document_id, treatment_id, clinic_id)
    select p_document, t.id, p_clinic
      from public.treatments t
     where t.id = any (p_treatments) and t.patient_id = p_patient and t.clinic_id = p_clinic
    on conflict do nothing;
  end if;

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

revoke execute on function
  public.consent_inbox(uuid),
  public.appointment_consent_missing(uuid),
  public.record_consent_override(uuid, text, uuid[]),
  public.consent_candidates(uuid),
  public.set_consent_settings(uuid, boolean, public.treatment_kind[]),
  public.add_patient_document(uuid, uuid, uuid, text, date, text, text, text[], uuid[])
  from public, anon;
grant execute on function
  public.consent_inbox(uuid),
  public.appointment_consent_missing(uuid),
  public.record_consent_override(uuid, text, uuid[]),
  public.consent_candidates(uuid),
  public.set_consent_settings(uuid, boolean, public.treatment_kind[]),
  public.add_patient_document(uuid, uuid, uuid, text, date, text, text, text[], uuid[])
  to authenticated;
revoke execute on all functions in schema private from public, anon;
