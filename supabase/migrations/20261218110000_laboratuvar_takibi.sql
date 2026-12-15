-- =============================================================================
-- Laboratuvar iş takibi: ölçü / prova / bitmiş iş hangi laboratuvarda, ne zaman dönecek.
--
--   Durumlar: labda (laboratuvarda) → provada (prova için klinikte) → labda … → hazir
--             (bitmiş iş klinikte) → takildi (hastaya takıldı). Her aşamada iptal (gerekçeyle).
--   * Beklenen dönüş günü geçen "labda" işler gecikmiş sayılır (Onay ve Hatırlatmalar'da).
--   * Hastanın sıradaki randevusu dönüşten önceyse uyarı gösterilir.
--   * Yetki: lab.takip (sahip, yönetici, hekim, asistan, resepsiyon). Fatura ve tutarlar
--     ayrı kalır (maliyet.*); bu modülde para yok.
--   * Kayıt silinmez; her durum değişikliği geçmişe yazılır.
-- =============================================================================

insert into public.role_permissions (role, permission) values
  ('sahip', 'lab.takip'), ('yonetici', 'lab.takip'), ('hekim', 'lab.takip'),
  ('asistan', 'lab.takip'), ('resepsiyonist', 'lab.takip')
on conflict do nothing;

-- Laboratuvar adlarını iş takibi yapanlar da görür
create policy "laboratuvar okuma (is takibi)" on public.labs for select to authenticated
  using (clinic_id in (select private.clinics_with('lab.takip')));

create table public.lab_jobs (
  id               uuid primary key default gen_random_uuid(),
  clinic_id        uuid not null,
  patient_id       uuid not null,
  treatment_id     uuid,
  lab_id           uuid not null,
  doctor_member_id uuid,
  work             text not null check (length(trim(work)) between 1 and 120),
  tooth            text check (tooth is null or length(tooth) <= 60),
  shade            text check (shade is null or length(shade) <= 20),
  status           text not null default 'labda'
                   check (status in ('labda', 'provada', 'hazir', 'takildi', 'iptal')),
  sent_on          date not null,
  due_on           date,
  note             text check (note is null or length(note) <= 500),
  created_by       uuid not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id),
  foreign key (clinic_id, treatment_id) references public.treatments (clinic_id, id),
  foreign key (clinic_id, lab_id) references public.labs (clinic_id, id),
  foreign key (clinic_id, doctor_member_id) references public.clinic_members (clinic_id, id),
  foreign key (clinic_id, created_by) references public.clinic_members (clinic_id, id)
);
create index lab_jobs_open_idx on public.lab_jobs (clinic_id, status) where status not in ('takildi', 'iptal');
create index lab_jobs_patient_idx on public.lab_jobs (patient_id, created_at desc);
alter table public.lab_jobs enable row level security;
grant select on public.lab_jobs to authenticated;
create policy "lab isi okuma" on public.lab_jobs for select to authenticated
  using (clinic_id in (select private.clinics_with('lab.takip')));
create trigger lab_jobs_audit after insert or update or delete on public.lab_jobs
  for each row execute function private.audit_row();

create table public.lab_job_events (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null,
  job_id     uuid not null,
  status     text not null,
  due_on     date,
  note       text,
  by_member  uuid not null,
  at         timestamptz not null default now(),
  foreign key (clinic_id, job_id) references public.lab_jobs (clinic_id, id),
  foreign key (clinic_id, by_member) references public.clinic_members (clinic_id, id)
);
create index lab_job_events_job_idx on public.lab_job_events (job_id, at);
alter table public.lab_job_events enable row level security;
grant select on public.lab_job_events to authenticated;
create policy "lab gecmisi okuma" on public.lab_job_events for select to authenticated
  using (clinic_id in (select private.clinics_with('lab.takip')));

-- Yeni iş: laboratuvar listeden seçilir ya da yeni adla eklenir
create function public.create_lab_job(
  p_clinic uuid, p_patient uuid, p_treatment uuid, p_lab uuid, p_lab_name text,
  p_work text, p_tooth text, p_shade text, p_doctor uuid, p_sent_on date, p_due_on date, p_note text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me  uuid := private.current_member(p_clinic);
  v_lab uuid := p_lab;
  v_id  uuid;
begin
  if v_me is null or not private.has_permission(p_clinic, 'lab.takip') then
    raise exception 'Laboratuvar işi kaydetme yetkiniz yok.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.patients where id = p_patient and clinic_id = p_clinic) then
    raise exception 'Hasta bulunamadı.' using errcode = 'P0002';
  end if;
  if p_treatment is not null and not exists (
       select 1 from public.treatments where id = p_treatment and clinic_id = p_clinic and patient_id = p_patient) then
    raise exception 'Tedavi bu hastaya ait değil.' using errcode = '23514';
  end if;
  if p_due_on is not null and p_due_on < p_sent_on then
    raise exception 'Dönüş günü gönderim gününden önce olamaz.' using errcode = '23514';
  end if;
  if v_lab is null then
    if length(trim(coalesce(p_lab_name, ''))) = 0 then
      raise exception 'Laboratuvar seçin ya da adını yazın.' using errcode = '23514';
    end if;
    insert into public.labs (clinic_id, name) values (p_clinic, trim(p_lab_name))
    on conflict (clinic_id, name) do update set active = true
    returning id into v_lab;
  elsif not exists (select 1 from public.labs where id = v_lab and clinic_id = p_clinic) then
    raise exception 'Laboratuvar bulunamadı.' using errcode = 'P0002';
  end if;

  insert into public.lab_jobs (clinic_id, patient_id, treatment_id, lab_id, doctor_member_id, work, tooth,
                               shade, sent_on, due_on, note, created_by)
  values (p_clinic, p_patient, p_treatment, v_lab, p_doctor, trim(p_work), nullif(trim(p_tooth), ''),
          nullif(trim(p_shade), ''), p_sent_on, p_due_on, nullif(trim(p_note), ''), v_me)
  returning id into v_id;
  insert into public.lab_job_events (clinic_id, job_id, status, due_on, note, by_member)
  values (p_clinic, v_id, 'labda', p_due_on, nullif(trim(p_note), ''), v_me);
  return v_id;
end;
$$;

-- Durum değiştir: izin verilen geçişler dışında hata verir
create function public.set_lab_job_status(p_job uuid, p_status text, p_due_on date, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  j    public.lab_jobs;
  v_me uuid;
  v_ok boolean;
begin
  select * into j from public.lab_jobs where id = p_job for update;
  if j.id is null then raise exception 'İş bulunamadı.' using errcode = 'P0002'; end if;
  v_me := private.current_member(j.clinic_id);
  if v_me is null or not private.has_permission(j.clinic_id, 'lab.takip') then
    raise exception 'Laboratuvar işi güncelleme yetkiniz yok.' using errcode = '42501';
  end if;
  v_ok := case j.status
    when 'labda'   then p_status in ('provada', 'hazir', 'iptal')
    when 'provada' then p_status in ('labda', 'iptal')
    when 'hazir'   then p_status in ('takildi', 'labda', 'iptal')
    else false
  end;
  if not v_ok then
    raise exception 'Bu iş bu duruma geçirilemez.' using errcode = '23514';
  end if;
  if p_status = 'iptal' and length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'İptal gerekçesi yazın.' using errcode = '23514';
  end if;
  if p_status = 'labda' and p_due_on is not null and p_due_on < (now() at time zone
       (select timezone from public.clinics where id = j.clinic_id))::date then
    raise exception 'Dönüş günü geçmiş bir gün olamaz.' using errcode = '23514';
  end if;

  update public.lab_jobs
     set status = p_status,
         due_on = case when p_status = 'labda' then p_due_on else due_on end,
         updated_at = now()
   where id = p_job;
  insert into public.lab_job_events (clinic_id, job_id, status, due_on, note, by_member)
  values (j.clinic_id, p_job, p_status, case when p_status = 'labda' then p_due_on end,
          nullif(trim(p_note), ''), v_me);
end;
$$;

-- Liste: hasta, laboratuvar ve hekim adı, sıradaki randevu ile (açık işler ya da bir hastanın tümü)
create function public.lab_job_list(p_clinic uuid, p_patient uuid default null)
returns table (
  id uuid, patient_id uuid, patient_name text, treatment_id uuid, lab_id uuid, lab_name text,
  doctor_member_id uuid, doctor_name text, work text, tooth text, shade text, status text,
  sent_on date, due_on date, note text, created_at timestamptz, updated_at timestamptz,
  next_start timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select j.id, j.patient_id, p.first_name || ' ' || p.last_name, j.treatment_id, j.lab_id, l.name,
         j.doctor_member_id, d.display_name, j.work, j.tooth, j.shade, j.status, j.sent_on, j.due_on,
         j.note, j.created_at, j.updated_at,
         (select min(a.starts_at) from public.appointments a
           where a.patient_id = j.patient_id and a.starts_at >= now() - interval '2 hours'
             and a.status not in ('iptal', 'gelmedi') and a.checked_out_at is null)
    from public.lab_jobs j
    join public.patients p on p.id = j.patient_id
    join public.labs l on l.id = j.lab_id
    left join public.clinic_members d on d.id = j.doctor_member_id
   where j.clinic_id = p_clinic
     and private.has_permission(p_clinic, 'lab.takip')
     and (case when p_patient is null then j.status not in ('takildi', 'iptal')
               else j.patient_id = p_patient end)
   order by j.due_on nulls last, j.created_at
$$;

revoke execute on function public.create_lab_job(uuid, uuid, uuid, uuid, text, text, text, text, uuid, date, date, text),
  public.set_lab_job_status(uuid, text, date, text),
  public.lab_job_list(uuid, uuid) from public, anon;
grant execute on function public.create_lab_job(uuid, uuid, uuid, uuid, text, text, text, text, uuid, date, date, text),
  public.set_lab_job_status(uuid, text, date, text),
  public.lab_job_list(uuid, uuid) to authenticated;
