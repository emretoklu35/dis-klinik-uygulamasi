-- =============================================================================
-- Klinik v2: hasta akışı, bekleme listesi, online talepler, iletişim izinleri, kontrol çağrısı,
-- mesaj otomasyonları + gönderim kuyruğu, gün sonu kasa, fatura işareti, iş kutusu.
--
--   * Mesajlar gerçek bir sağlayıcıya (WhatsApp/SMS) gönderilmez: message_outbox'a "kuyrukta"
--     olarak yazılır. Sağlayıcı bağlanınca bu kuyruk işlenecek. İzni olmayan hastaya yazılmaz.
--   * e-Arşiv: GİB entegratörü bağlı değil; ödemeye yalnızca fatura numarası işaretlenir.
-- =============================================================================

insert into public.role_permissions (role, permission)
select r.role::public.clinic_role, p.permission
from (values
  ('sahip',         array['hasta.akis', 'iletisim.yonet', 'kasa.kapat']),
  ('yonetici',      array['hasta.akis', 'iletisim.yonet', 'kasa.kapat']),
  ('hekim',         array['hasta.akis']),
  ('resepsiyonist', array['hasta.akis', 'iletisim.yonet', 'kasa.kapat']),
  ('asistan',       array['hasta.akis']),
  ('muhasebe',      array['kasa.kapat'])
) as r(role, perms)
cross join lateral unnest(r.perms) as p(permission)
on conflict do nothing;

-- 1) Hasta akışı -----------------------------------------------------------------------
alter table public.appointments
  add column arrived_at     timestamptz,
  add column seated_at      timestamptz,
  add column finished_at    timestamptz,
  add column checked_out_at timestamptz;
grant select (arrived_at, seated_at, finished_at, checked_out_at) on public.appointments to authenticated;

-- p_stage: bekleme (geldi) | koltukta | odeme (seans bitti) | cikti | geri (bir adım geri al)
create function public.set_appointment_flow(p_appointment uuid, p_stage text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  a public.appointments%rowtype;
begin
  select * into a from public.appointments where id = p_appointment;
  if not found then
    raise exception 'Randevu bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.has_permission(a.clinic_id, 'hasta.akis') then
    raise exception 'Hasta akışını güncelleme yetkiniz yok.' using errcode = '42501';
  end if;
  if a.status in ('iptal', 'gelmedi') then
    raise exception 'İptal edilmiş ya da gelmedi işaretli randevu ilerletilemez.' using errcode = '23514';
  end if;
  if p_stage = 'bekleme' then
    update public.appointments
       set arrived_at = coalesce(arrived_at, now()),
           status = case when status = 'bekliyor' then 'onaylandi' else status end
     where id = p_appointment;
  elsif p_stage = 'koltukta' then
    update public.appointments
       set arrived_at = coalesce(arrived_at, now()), seated_at = coalesce(seated_at, now()),
           status = case when status = 'bekliyor' then 'onaylandi' else status end
     where id = p_appointment;
  elsif p_stage = 'odeme' then
    update public.appointments
       set arrived_at = coalesce(arrived_at, now()), seated_at = coalesce(seated_at, now()),
           finished_at = coalesce(finished_at, now())
     where id = p_appointment;
  elsif p_stage = 'cikti' then
    update public.appointments
       set arrived_at = coalesce(arrived_at, now()), seated_at = coalesce(seated_at, now()),
           finished_at = coalesce(finished_at, now()), checked_out_at = now(), status = 'tamamlandi'
     where id = p_appointment;
  elsif p_stage = 'geri' then
    update public.appointments
       set checked_out_at = null,
           finished_at = case when checked_out_at is null then null else finished_at end,
           seated_at = case when finished_at is null and checked_out_at is null then null else seated_at end,
           arrived_at = case when seated_at is null and finished_at is null and checked_out_at is null then null else arrived_at end,
           status = case when status = 'tamamlandi' and checked_out_at is not null then 'onaylandi' else status end
     where id = p_appointment;
  else
    raise exception 'Bilinmeyen aşama.' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.set_appointment_flow(uuid, text) from public, anon;
grant execute on function public.set_appointment_flow(uuid, text) to authenticated;

-- 2) Bekleme listesi -------------------------------------------------------------------
create table public.waitlist_entries (
  id               uuid primary key default gen_random_uuid(),
  clinic_id        uuid not null,
  patient_id       uuid not null,
  procedure        text not null check (length(trim(procedure)) > 0),
  preference       text,
  doctor_member_id uuid,
  created_by       uuid references auth.users (id) default auth.uid(),
  created_at       timestamptz not null default now(),
  resolved_at      timestamptz,
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id)
);
alter table public.waitlist_entries enable row level security;
grant select on public.waitlist_entries to authenticated;
grant insert (clinic_id, patient_id, procedure, preference, doctor_member_id) on public.waitlist_entries to authenticated;
grant update (resolved_at) on public.waitlist_entries to authenticated;
create policy "bekleme listesi okuma" on public.waitlist_entries for select to authenticated
  using (clinic_id in (select private.clinics_with('randevu.oku')));
create policy "bekleme listesi ekleme" on public.waitlist_entries for insert to authenticated
  with check (clinic_id in (select private.clinics_with('randevu.yaz')));
create policy "bekleme listesi guncelleme" on public.waitlist_entries for update to authenticated
  using (clinic_id in (select private.clinics_with('randevu.yaz')))
  with check (clinic_id in (select private.clinics_with('randevu.yaz')));

-- 3) Online randevu talepleri ----------------------------------------------------------
create table public.appointment_requests (
  id              uuid primary key default gen_random_uuid(),
  clinic_id       uuid not null references public.clinics (id),
  full_name       text not null,
  phone           text not null,
  procedure       text,
  preferred_start timestamptz,
  source          text not null default 'web',
  status          text not null default 'bekliyor' check (status in ('bekliyor', 'onaylandi', 'reddedildi')),
  appointment_id  uuid,
  handled_by      uuid references auth.users (id),
  handled_at      timestamptz,
  created_at      timestamptz not null default now()
);
alter table public.appointment_requests enable row level security;
grant select on public.appointment_requests to authenticated;
create policy "online talep okuma" on public.appointment_requests for select to authenticated
  using (clinic_id in (select private.clinics_with('randevu.oku')));

create function public.handle_appointment_request(p_request uuid, p_approve boolean, p_appointment uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
begin
  select clinic_id into v_clinic from public.appointment_requests where id = p_request and status = 'bekliyor';
  if v_clinic is null then
    raise exception 'Talep bulunamadı ya da zaten yanıtlanmış.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_clinic, 'randevu.yaz') then
    raise exception 'Randevu yazma yetkiniz yok.' using errcode = '42501';
  end if;
  if p_approve and p_appointment is null then
    raise exception 'Onay için oluşturulan randevu gerekli.' using errcode = '23514';
  end if;
  update public.appointment_requests
     set status = case when p_approve then 'onaylandi' else 'reddedildi' end,
         appointment_id = p_appointment, handled_by = auth.uid(), handled_at = now()
   where id = p_request;
end;
$$;
revoke execute on function public.handle_appointment_request(uuid, boolean, uuid) from public, anon;
grant execute on function public.handle_appointment_request(uuid, boolean, uuid) to authenticated;

-- 4) İletişim izinleri, KVKK, kontrol süresi -------------------------------------------
alter table public.patients
  add column sms_ok          boolean not null default false,
  add column whatsapp_ok     boolean not null default false,
  add column call_ok         boolean not null default true,
  add column kvkk_signed_at  timestamptz,
  add column recall_months   smallint not null default 6 check (recall_months between 0 and 36),
  add column referral_source text;
grant select (sms_ok, whatsapp_ok, call_ok, kvkk_signed_at, recall_months, referral_source) on public.patients to authenticated;
grant insert (sms_ok, whatsapp_ok, call_ok, kvkk_signed_at, recall_months, referral_source) on public.patients to authenticated;
grant update (sms_ok, whatsapp_ok, call_ok, kvkk_signed_at, recall_months, referral_source) on public.patients to authenticated;

-- Kontrolü gelen hastalar: son tamamlanan randevudan recall_months geçmiş, ileri randevusu yok
create function public.recall_due(p_clinic uuid)
returns table (patient_id uuid, full_name text, phone text, last_visit date, due_date date,
               sms_ok boolean, whatsapp_ok boolean)
language sql stable security definer set search_path = ''
as $$
  with last as (
    select a.patient_id, max(a.starts_at) as last_at
      from public.appointments a
     where a.clinic_id = p_clinic and a.status = 'tamamlandi' and a.patient_id is not null
     group by a.patient_id
  )
  select p.id, p.first_name || ' ' || p.last_name, p.phone, (l.last_at)::date,
         ((l.last_at)::date + make_interval(months => p.recall_months))::date,
         p.sms_ok, p.whatsapp_ok
    from last l
    join public.patients p on p.id = l.patient_id
   where private.has_permission(p_clinic, 'hasta.temel.oku')
     and p.archived_at is null and p.recall_months > 0
     and (l.last_at)::date + make_interval(months => p.recall_months) <= current_date
     and not exists (select 1 from public.appointments f
                      where f.patient_id = p.id and f.starts_at > now() and f.status in ('bekliyor', 'onaylandi'))
   order by 5
$$;
revoke execute on function public.recall_due(uuid) from public, anon;
grant execute on function public.recall_due(uuid) to authenticated;

-- 5) Mesaj otomasyonları ve gönderim kuyruğu -------------------------------------------
create table public.message_automations (
  clinic_id  uuid not null references public.clinics (id),
  kind       text not null check (kind in ('randevu_24s', 'randevu_2s', 'form', 'recall', 'taksit', 'anket', 'dogum_gunu')),
  enabled    boolean not null default false,
  updated_by uuid references auth.users (id) default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (clinic_id, kind)
);
alter table public.message_automations enable row level security;
grant select on public.message_automations to authenticated;
create policy "otomasyon okuma" on public.message_automations for select to authenticated
  using (clinic_id in (select private.clinics_with('klinik.oku')));

create function public.set_message_automation(p_clinic uuid, p_kind text, p_enabled boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_permission(p_clinic, 'iletisim.yonet') then
    raise exception 'İletişim ayarlarını değiştirme yetkiniz yok.' using errcode = '42501';
  end if;
  insert into public.message_automations (clinic_id, kind, enabled)
  values (p_clinic, p_kind, p_enabled)
  on conflict (clinic_id, kind) do update set enabled = excluded.enabled, updated_by = auth.uid(), updated_at = now();
end;
$$;
revoke execute on function public.set_message_automation(uuid, text, boolean) from public, anon;
grant execute on function public.set_message_automation(uuid, text, boolean) to authenticated;

create table public.message_outbox (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null,
  patient_id  uuid not null,
  channel     text not null check (channel in ('whatsapp', 'sms')),
  kind        text not null,
  body        text not null,
  status      text not null default 'kuyrukta' check (status in ('kuyrukta', 'gonderildi', 'basarisiz')),
  created_by  uuid references auth.users (id) default auth.uid(),
  created_at  timestamptz not null default now(),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id)
);
create index message_outbox_patient_idx on public.message_outbox (patient_id, created_at desc);
alter table public.message_outbox enable row level security;
grant select on public.message_outbox to authenticated;
create policy "mesaj okuma" on public.message_outbox for select to authenticated
  using (clinic_id in (select private.clinics_with('hasta.temel.oku')));

-- İzni olmayan hasta atlanır. Gövdede {ad} hastanın adıyla değiştirilir.
create function public.queue_messages(p_clinic uuid, p_patients uuid[], p_channel text, p_kind text, p_body text)
returns table (queued integer, skipped integer)
language plpgsql security definer set search_path = ''
as $$
declare
  v_q integer;
  v_total integer := coalesce(array_length(p_patients, 1), 0);
begin
  if not private.has_permission(p_clinic, 'iletisim.yonet') then
    raise exception 'Mesaj gönderme yetkiniz yok.' using errcode = '42501';
  end if;
  if p_channel not in ('whatsapp', 'sms') then
    raise exception 'Kanal WhatsApp ya da SMS olmalı.' using errcode = '23514';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Mesaj boş olamaz.' using errcode = '23514';
  end if;
  insert into public.message_outbox (clinic_id, patient_id, channel, kind, body)
  select p_clinic, p.id, p_channel, p_kind, replace(p_body, '{ad}', p.first_name)
    from public.patients p
   where p.clinic_id = p_clinic and p.id = any (p_patients) and p.archived_at is null
     and case when p_channel = 'sms' then p.sms_ok else p.whatsapp_ok end;
  get diagnostics v_q = row_count;
  return query select v_q, v_total - v_q;
end;
$$;
revoke execute on function public.queue_messages(uuid, uuid[], text, text, text) from public, anon;
grant execute on function public.queue_messages(uuid, uuid[], text, text, text) to authenticated;

-- 6) Gün sonu kasa ve fatura işareti ---------------------------------------------------
create table public.cash_closings (
  id              uuid primary key default gen_random_uuid(),
  clinic_id       uuid not null references public.clinics (id),
  day             date not null,
  expected_cash   integer not null,
  counted_cash    integer not null check (counted_cash >= 0),
  note            text,
  closed_by       uuid references auth.users (id) default auth.uid(),
  closed_by_name  text,
  created_at      timestamptz not null default now(),
  unique (clinic_id, day)
);
alter table public.cash_closings enable row level security;
grant select on public.cash_closings to authenticated;
create policy "kasa kapanisi okuma" on public.cash_closings for select to authenticated
  using (clinic_id in (select private.clinics_with('odeme.oku')));

create function public.close_cash_day(p_clinic uuid, p_day date, p_counted integer, p_note text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_expected integer;
  v_id uuid;
begin
  if not private.has_permission(p_clinic, 'kasa.kapat') then
    raise exception 'Kasayı kapatma yetkiniz yok.' using errcode = '42501';
  end if;
  if p_counted is null or p_counted < 0 then
    raise exception 'Sayılan nakit tutarını girin.' using errcode = '23514';
  end if;
  select coalesce(sum(amount), 0) into v_expected
    from public.patient_payments
   where clinic_id = p_clinic and method = 'nakit' and paid_on = p_day and cancelled_at is null;
  if p_counted <> v_expected and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'Kasada fark var; farkın sebebini yazın.' using errcode = '23514';
  end if;
  insert into public.cash_closings (clinic_id, day, expected_cash, counted_cash, note, closed_by_name)
  values (p_clinic, p_day, v_expected, p_counted, nullif(trim(coalesce(p_note, '')), ''), private.member_name(p_clinic))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Bu günün kasası zaten kapatılmış.' using errcode = '23505';
end;
$$;
revoke execute on function public.close_cash_day(uuid, date, integer, text) from public, anon;
grant execute on function public.close_cash_day(uuid, date, integer, text) to authenticated;

alter table public.patient_payments
  add column invoice_no  text,
  add column invoiced_at timestamptz;
grant select (invoice_no, invoiced_at) on public.patient_payments to authenticated;

create function public.mark_payment_invoiced(p_payment uuid, p_invoice_no text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
begin
  select clinic_id into v_clinic from public.patient_payments where id = p_payment and cancelled_at is null;
  if v_clinic is null then
    raise exception 'Ödeme bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_clinic, 'kasa.kapat') then
    raise exception 'Fatura işaretleme yetkiniz yok.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_invoice_no, ''))) = 0 then
    raise exception 'Fatura numarasını yazın.' using errcode = '23514';
  end if;
  update public.patient_payments set invoice_no = trim(p_invoice_no), invoiced_at = now() where id = p_payment;
end;
$$;
revoke execute on function public.mark_payment_invoiced(uuid, text) from public, anon;
grant execute on function public.mark_payment_invoiced(uuid, text) to authenticated;

-- 7) İş kutusu: yetkiye göre sayılar (yetkisi olmayan kalem null döner) ----------------
create function public.work_inbox(p_clinic uuid)
returns table (unconfirmed integer, late_installments integer, late_amount bigint, low_stock integer,
               recall integer, requests integer, waitlist integer, missing_kvkk integer)
language sql stable security definer set search_path = ''
as $$
  select
    case when private.has_permission(p_clinic, 'randevu.oku') then
      (select count(*)::int from public.appointments a
        where a.clinic_id = p_clinic and a.status = 'bekliyor'
          and a.starts_at >= now() and a.starts_at < (current_date + 2)::timestamptz) end,
    case when private.has_permission(p_clinic, 'odeme.oku') then
      (select count(*)::int from public.installment_status i where i.clinic_id = p_clinic and i.status = 'gecikti') end,
    case when private.has_permission(p_clinic, 'odeme.oku') then
      (select coalesce(sum(i.amount - i.paid), 0)::bigint from public.installment_status i where i.clinic_id = p_clinic and i.status = 'gecikti') end,
    case when private.has_permission(p_clinic, 'stok.oku') then
      (select count(*)::int from public.stock_items s
         left join public.stock_levels l on l.item_id = s.id
        where s.clinic_id = p_clinic and s.active and s.min_level > 0 and coalesce(l.quantity, 0) < s.min_level) end,
    case when private.has_permission(p_clinic, 'hasta.temel.oku') then
      (select count(*)::int from public.recall_due(p_clinic)) end,
    case when private.has_permission(p_clinic, 'randevu.oku') then
      (select count(*)::int from public.appointment_requests r where r.clinic_id = p_clinic and r.status = 'bekliyor') end,
    case when private.has_permission(p_clinic, 'randevu.oku') then
      (select count(*)::int from public.waitlist_entries w where w.clinic_id = p_clinic and w.resolved_at is null) end,
    case when private.has_permission(p_clinic, 'hasta.temel.oku') then
      (select count(distinct a.patient_id)::int from public.appointments a
         join public.patients p on p.id = a.patient_id
        where a.clinic_id = p_clinic and p.kvkk_signed_at is null and a.status in ('bekliyor', 'onaylandi')
          and a.starts_at >= current_date::timestamptz and a.starts_at < (current_date + 2)::timestamptz) end
$$;
revoke execute on function public.work_inbox(uuid) from public, anon;
grant execute on function public.work_inbox(uuid) to authenticated;

-- Demo verisi: izinler, KVKK, örnek talepler, bekleme listesi, açık otomasyonlar
update public.patients set sms_ok = true, whatsapp_ok = true, kvkk_signed_at = created_at
 where clinic_id = 'c0000000-0000-4000-8000-000000000001'
   and id <> 'e0000000-0000-4000-8000-000000000004';
insert into public.message_automations (clinic_id, kind, enabled)
select 'c0000000-0000-4000-8000-000000000001', k, k <> 'dogum_gunu'
  from unnest(array['randevu_24s', 'randevu_2s', 'form', 'recall', 'taksit', 'anket', 'dogum_gunu']) as k
 where exists (select 1 from public.clinics where id = 'c0000000-0000-4000-8000-000000000001');
insert into public.appointment_requests (clinic_id, full_name, phone, procedure, preferred_start, source)
select 'c0000000-0000-4000-8000-000000000001', v.n, v.p, v.pr, (current_date + v.d) + v.t, v.s
  from (values ('Deniz Yalçın', '0500 000 00 31', 'Beyazlatma', 1, time '15:30', 'Web sitesi'),
               ('Kerem Polat', '0500 000 00 32', 'Muayene', 2, time '10:00', 'Instagram')) as v(n, p, pr, d, t, s)
 where exists (select 1 from public.clinics where id = 'c0000000-0000-4000-8000-000000000001');
insert into public.waitlist_entries (clinic_id, patient_id, procedure, preference)
select 'c0000000-0000-4000-8000-000000000001', v.p::uuid, v.pr, v.pf
  from (values ('e0000000-0000-4000-8000-000000000001', 'Kontrol muayenesi', 'Öğleden sonra · her gün'),
               ('e0000000-0000-4000-8000-000000000003', 'Kanal tedavisi devamı', '13:00 sonrası')) as v(p, pr, pf)
 where exists (select 1 from public.patients where id = v.p::uuid);
