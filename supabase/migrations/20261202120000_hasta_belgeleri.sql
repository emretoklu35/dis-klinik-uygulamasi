-- =============================================================================
-- Hasta belgeleri: hastanın el yazısı ve ıslak imzasıyla doldurduğu kâğıt formların
-- taranmış/fotoğraflanmış kopyaları (KVKK onamı, anamnez, tedavi onamı, diğer).
--
--   * Yükleme: resepsiyon, hekim, yönetim (belge.yaz).
--   * Görme: aynı kişiler (belge.oku). ANAMNEZ sağlık bilgisi içerdiği için dosyasını
--     yalnızca sağlık ayrıntısını görebilen (hekim) açar; diğerleri yalnızca "yüklendi" kaydını görür.
--   * Dosyalar değiştirilemez ve silinemez (hukuki kanıt). Yönetim belgeyi gerekçeyle
--     "geçersiz" işaretleyebilir; kayıt ve dosya durur.
--   * KVKK formu yüklenince hastanın KVKK onamı imzalı sayılır.
-- =============================================================================

insert into public.role_permissions (role, permission) values
  ('sahip', 'belge.oku'), ('sahip', 'belge.yaz'),
  ('yonetici', 'belge.oku'), ('yonetici', 'belge.yaz'),
  ('hekim', 'belge.oku'), ('hekim', 'belge.yaz'),
  ('resepsiyonist', 'belge.oku'), ('resepsiyonist', 'belge.yaz')
on conflict do nothing;

create table public.patient_documents (
  id             uuid primary key,
  clinic_id      uuid not null,
  patient_id     uuid not null,
  kind           text not null check (kind in ('kvkk', 'anamnez', 'tedavi_onam', 'diger')),
  title          text check (title is null or length(title) <= 120),
  note           text check (note is null or length(note) <= 500),
  signed_on      date not null,
  paths          text[] not null check (cardinality(paths) between 1 and 10),
  uploaded_by    uuid not null,
  uploaded_at    timestamptz not null default now(),
  voided_at      timestamptz,
  voided_by      uuid,
  void_reason    text check (void_reason is null or length(void_reason) <= 300),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id),
  foreign key (clinic_id, uploaded_by) references public.clinic_members (clinic_id, id),
  foreign key (clinic_id, voided_by) references public.clinic_members (clinic_id, id)
);
create index patient_documents_patient_idx on public.patient_documents (patient_id, uploaded_at desc);

alter table public.patient_documents enable row level security;
grant select on public.patient_documents to authenticated;
-- Yazma yalnızca fonksiyonlarla (yol ve dosya denetimi için)
create policy "belge okuma" on public.patient_documents for select to authenticated
  using (clinic_id in (select private.clinics_with('belge.oku')));

-- Depolama: <klinik>/<hasta>/<tür>/<belge>/<sayfa>.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('belgeler', 'belgeler', false, 10485760, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "belge dosyasi okuma" on storage.objects for select to authenticated
  using (
    bucket_id = 'belgeler'
    and (storage.foldername(name))[1] in (select c::text from private.clinics_with('belge.oku') c)
    and ((storage.foldername(name))[3] <> 'anamnez'
         or (storage.foldername(name))[1] in (select c::text from private.clinics_with('saglik.detay.oku') c))
  );

create policy "belge dosyasi yukleme" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'belgeler'
    and (storage.foldername(name))[1] in (select c::text from private.clinics_with('belge.yaz') c)
    and (storage.foldername(name))[3] in ('kvkk', 'anamnez', 'tedavi_onam', 'diger')
  );
-- Güncelleme ve silme politikası bilerek yok: belgeler değiştirilemez ve silinemez.

-- Belge kaydı (dosyalar önceden yüklenmiş olmalı)
create function public.add_patient_document(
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
  if v_me is null or not private.has_permission(p_clinic, 'belge.yaz') then
    raise exception 'Belge yükleme yetkiniz yok.' using errcode = '42501';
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

  if p_kind = 'kvkk' then
    update public.patients
       set kvkk_signed_at = (p_signed_on + time '12:00') at time zone v_tz
     where id = p_patient and kvkk_signed_at is null;
  end if;
  return p_document;
end;
$$;

-- Yönetim: belgeyi gerekçeyle geçersiz say (dosya ve kayıt kalır)
create function public.void_patient_document(p_document uuid, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  d public.patient_documents;
  v_me uuid;
begin
  select * into d from public.patient_documents where id = p_document;
  if d.id is null then raise exception 'Belge bulunamadı.' using errcode = 'P0002'; end if;
  v_me := private.current_member(d.clinic_id);
  if v_me is null or private.task_level(v_me) <> 1 then
    raise exception 'Belgeyi yalnızca yönetim geçersiz sayabilir.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Geçersiz sayma gerekçesi yazın.' using errcode = '23514';
  end if;
  update public.patient_documents
     set voided_at = now(), voided_by = v_me, void_reason = trim(p_reason)
   where id = p_document and voided_at is null;
end;
$$;

revoke execute on function public.add_patient_document(uuid, uuid, uuid, text, date, text, text, text[]),
  public.void_patient_document(uuid, text) from public, anon;
grant execute on function public.add_patient_document(uuid, uuid, uuid, text, date, text, text, text[]),
  public.void_patient_document(uuid, text) to authenticated;
