-- İş kutusu düzeltmeleri
--  1) "Bugün ve yarın" kliniğin saat dilimine göre hesaplanır. Önceden veritabanının UTC günü
--     kullanılıyordu; gece yarısından sonraki ilk saatlerde sayı, uygulamanın gösterdiği hasta
--     listesiyle uyuşmuyordu.
--  2) "KVKK formu yok": yalnızca yaklaşan randevusu olanları değil, KVKK formu imzalanmamış tüm
--     aktif hastaları sayar. Bu satırı formu imzalatan resepsiyon ve yönetim görür (kvkk.takip);
--     hekim ve asistan görmez.

insert into public.role_permissions (role, permission) values
  ('sahip', 'kvkk.takip'), ('yonetici', 'kvkk.takip'), ('resepsiyonist', 'kvkk.takip')
on conflict do nothing;

-- Her rol yalnızca kendi işini görür (yetkiler değişmez; yalnızca iş kutusunda ne gösterildiği):
--   teyit, KVKK, online talep, kontrol, bekleme listesi : resepsiyon, yönetim
--   geciken taksit                                     : resepsiyon, muhasebe, yönetim
--   kritik stok                                        : asistan, yönetim
create function private.inbox_for(p_clinic uuid, p_roles public.clinic_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.member_roles r
     where r.member_id = private.current_member(p_clinic)
       and (r.role = any (p_roles) or r.role in ('sahip', 'yonetici'))
  )
$$;
grant execute on function private.inbox_for(uuid, public.clinic_role[]) to authenticated;

create or replace function public.work_inbox(p_clinic uuid)
returns table (unconfirmed integer, late_installments integer, late_amount bigint, low_stock integer,
               recall integer, requests integer, waitlist integer, missing_kvkk integer)
language sql stable security definer set search_path = ''
as $$
  with d as (
    select ((now() at time zone c.timezone)::date + 2)::timestamp at time zone c.timezone as day_end
      from public.clinics c where c.id = p_clinic
  ),
  r as (
    select private.inbox_for(p_clinic, '{resepsiyonist}') as front,
           private.inbox_for(p_clinic, '{resepsiyonist,muhasebe}') as money,
           private.inbox_for(p_clinic, '{asistan}') as stock
  )
  select
    case when r.front and private.has_permission(p_clinic, 'randevu.oku') then
      (select count(*)::int from public.appointments a, d
        where a.clinic_id = p_clinic and a.status = 'bekliyor'
          and a.starts_at >= now() and a.starts_at < d.day_end) end,
    case when r.money and private.has_permission(p_clinic, 'odeme.oku') then
      (select count(*)::int from public.installment_status i where i.clinic_id = p_clinic and i.status = 'gecikti') end,
    case when r.money and private.has_permission(p_clinic, 'odeme.oku') then
      (select coalesce(sum(i.amount - i.paid), 0)::bigint from public.installment_status i where i.clinic_id = p_clinic and i.status = 'gecikti') end,
    case when r.stock and private.has_permission(p_clinic, 'stok.oku') then
      (select count(*)::int from public.stock_items s
         left join public.stock_levels l on l.item_id = s.id
        where s.clinic_id = p_clinic and s.active and s.min_level > 0 and coalesce(l.quantity, 0) < s.min_level) end,
    case when r.front and private.has_permission(p_clinic, 'hasta.temel.oku') then
      (select count(*)::int from public.recall_due(p_clinic)) end,
    case when r.front and private.has_permission(p_clinic, 'randevu.oku') then
      (select count(*)::int from public.appointment_requests q where q.clinic_id = p_clinic and q.status = 'bekliyor') end,
    case when r.front and private.has_permission(p_clinic, 'randevu.oku') then
      (select count(*)::int from public.waitlist_entries w where w.clinic_id = p_clinic and w.resolved_at is null) end,
    case when private.has_permission(p_clinic, 'kvkk.takip') then
      (select count(*)::int from public.patients p
        where p.clinic_id = p_clinic and p.archived_at is null and p.kvkk_signed_at is null) end
  from r
$$;

-- 3) KVKK onamı yalnızca imzalı form yüklenerek işaretlenir (elle "imzalandı" denemez).
--    Hukuki tutarlılık: sistemde "imzalı" görünen her hastanın imzalı formu Belgeler'de bulunur.
revoke insert (kvkk_signed_at), update (kvkk_signed_at) on public.patients from authenticated;

-- KVKK formu geçersiz sayılırsa ve başka geçerli KVKK formu yoksa onam kalkar.
create or replace function public.void_patient_document(p_document uuid, p_reason text)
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

  if d.kind = 'kvkk' and not exists (
       select 1 from public.patient_documents x
        where x.patient_id = d.patient_id and x.kind = 'kvkk' and x.voided_at is null) then
    update public.patients set kvkk_signed_at = null where id = d.patient_id;
  end if;
end;
$$;

-- 4) Belge türüne göre yükleme yetkisi. Hekim belge yüklemez, yalnızca görür.
--    KVKK: resepsiyon, yönetim · Anamnez: resepsiyon, asistan, yönetim
--    Tedavi onamı ve diğer: asistan, resepsiyon, yönetim
delete from public.role_permissions where role = 'hekim' and permission = 'belge.yaz';
insert into public.role_permissions (role, permission) values
  ('asistan', 'belge.oku'), ('asistan', 'belge.yaz'),
  ('sahip', 'belge.kvkk'), ('yonetici', 'belge.kvkk'), ('resepsiyonist', 'belge.kvkk'),
  ('sahip', 'belge.anamnez'), ('yonetici', 'belge.anamnez'), ('resepsiyonist', 'belge.anamnez'),
  ('asistan', 'belge.anamnez')
on conflict do nothing;

create function private.can_upload_document(p_clinic uuid, p_kind text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_kind
    when 'kvkk' then private.has_permission(p_clinic, 'belge.kvkk')
    when 'anamnez' then private.has_permission(p_clinic, 'belge.anamnez')
    when 'tedavi_onam' then private.has_permission(p_clinic, 'belge.yaz')
    when 'diger' then private.has_permission(p_clinic, 'belge.yaz')
    else false end
$$;
grant execute on function private.can_upload_document(uuid, text) to authenticated;

drop policy "belge dosyasi yukleme" on storage.objects;
create policy "belge dosyasi yukleme" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'belgeler'
    and (storage.foldername(name))[1] in (select c::text from private.clinics_with('belge.yaz') c)
    and private.can_upload_document(((storage.foldername(name))[1])::uuid, (storage.foldername(name))[3])
  );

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

  if p_kind = 'kvkk' then
    update public.patients
       set kvkk_signed_at = (p_signed_on + time '12:00') at time zone v_tz
     where id = p_patient and kvkk_signed_at is null;
  end if;
  return p_document;
end;
$$;
