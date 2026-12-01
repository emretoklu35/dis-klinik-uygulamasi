-- =============================================================================
-- Sonraki seans: hekim seansı kapatırken "ne zaman, ne kadar süre, hangi işlem" bilgisini girer;
-- resepsiyon çıkışta bu bilgiyle randevu verir.
--   * Hastaya yeni randevu verilince sonraki seans kendiliğinden "planlandı" olur.
--   * Randevu verilmeden hasta çıkarsa (ya da gün geçerse) resepsiyonun Aranacaklar
--     listesine "Sonraki seans" olarak düşer.
-- =============================================================================

create table public.next_visits (
  id               uuid primary key default gen_random_uuid(),
  clinic_id        uuid not null,
  patient_id       uuid not null,
  from_appointment uuid unique,
  doctor_member_id uuid not null,
  procedure        text not null check (length(trim(procedure)) between 1 and 160),
  after_days       int not null check (after_days between 0 and 400),
  duration_min     int not null check (duration_min between 10 and 240),
  note             text check (note is null or length(note) <= 300),
  created_by       uuid,
  created_at       timestamptz not null default now(),
  booked_appointment_id uuid,
  booked_at        timestamptz,
  cancelled_at     timestamptz,
  cancel_reason    text check (cancel_reason is null or length(cancel_reason) <= 300),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id),
  foreign key (clinic_id, doctor_member_id) references public.clinic_members (clinic_id, id),
  foreign key (clinic_id, created_by) references public.clinic_members (clinic_id, id)
);
create index next_visits_open_idx on public.next_visits (clinic_id, patient_id)
  where booked_at is null and cancelled_at is null;
alter table public.next_visits enable row level security;
grant select on public.next_visits to authenticated;
create policy "sonraki seans okuma" on public.next_visits for select to authenticated
  using (clinic_id in (select private.clinics_with('randevu.oku')));

-- Hekim: sonraki seansı belirler (aynı randevu için tekrar çağrılırsa günceller)
create function public.set_next_visit(p_appointment uuid, p_procedure text, p_after_days int,
                                      p_duration int, p_note text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  a    public.appointments;
  v_me uuid;
  v_id uuid;
begin
  select * into a from public.appointments where id = p_appointment;
  if a.id is null or a.patient_id is null then
    raise exception 'Randevu ya da hasta bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.has_permission(a.clinic_id, 'tedavi.yaz') then
    raise exception 'Sonraki seansı yalnızca hekim belirler.' using errcode = '42501';
  end if;
  v_me := private.current_member(a.clinic_id);
  insert into public.next_visits (clinic_id, patient_id, from_appointment, doctor_member_id, procedure,
                                  after_days, duration_min, note, created_by)
  values (a.clinic_id, a.patient_id, a.id, a.doctor_member_id, trim(p_procedure), p_after_days, p_duration,
          nullif(trim(p_note), ''), v_me)
  on conflict (from_appointment) do update
     set procedure = excluded.procedure, after_days = excluded.after_days,
         duration_min = excluded.duration_min, note = excluded.note
  returning id into v_id;
  -- Hastanın zaten ileri tarihli randevusu varsa planlanmış sayılır
  update public.next_visits n
     set booked_appointment_id = f.id, booked_at = now()
    from (select id from public.appointments
           where patient_id = a.patient_id and id <> a.id and starts_at > now()
             and status in ('bekliyor', 'onaylandi')
           order by starts_at limit 1) f
   where n.id = v_id and n.booked_at is null;
  return v_id;
end;
$$;

-- Resepsiyon: hasta istemiyor vb. (randevusuz kapatma)
create function public.cancel_next_visit(p_next uuid, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_clinic uuid;
begin
  select clinic_id into v_clinic from public.next_visits where id = p_next;
  if v_clinic is null then raise exception 'Kayıt bulunamadı.' using errcode = 'P0002'; end if;
  if not private.has_permission(v_clinic, 'randevu.yaz') then
    raise exception 'Yetkiniz yok.' using errcode = '42501';
  end if;
  update public.next_visits set cancelled_at = now(), cancel_reason = nullif(trim(p_reason), '')
   where id = p_next and booked_at is null and cancelled_at is null;
end;
$$;

-- Hastaya yeni randevu verilince açık sonraki seans "planlandı" olur
create function private.next_visit_booked()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.patient_id is not null and new.status in ('bekliyor', 'onaylandi') and new.starts_at > now() then
    update public.next_visits
       set booked_appointment_id = new.id, booked_at = now()
     where patient_id = new.patient_id and booked_at is null and cancelled_at is null
       and (from_appointment is null or from_appointment <> new.id);
  end if;
  return new;
end;
$$;
create trigger appointments_next_visit_booked after insert or update of patient_id on public.appointments
  for each row execute function private.next_visit_booked();

-- Aranacaklar: yeni neden "sonraki"
alter table public.call_logs drop constraint call_logs_reason_check;
alter table public.call_logs add constraint call_logs_reason_check
  check (reason in ('gelmedi', 'sonrasi', 'kontrol', 'taksit', 'yarim', 'sonraki'));

create or replace function public.call_list(p_clinic uuid)
returns table (
  patient_id uuid, full_name text, phone text, reason text, ref_id uuid,
  ref_at timestamptz, label text, amount bigint, n1 int, n2 int,
  attempts int, last_outcome text
)
language plpgsql stable security definer set search_path = ''
as $$
declare v_tz text; v_today date;
begin
  if not (private.has_permission(p_clinic, 'randevu.yaz') and private.has_permission(p_clinic, 'hasta.temel.oku')) then
    raise exception 'Arama listesini görme yetkiniz yok.' using errcode = '42501';
  end if;
  select timezone into v_tz from public.clinics where id = p_clinic;
  v_today := (now() at time zone v_tz)::date;
  return query
  with cand as (
    -- Randevuya gelmeyen (son 7 gün), ileri randevusu yok
    select a.patient_id as pid, 'gelmedi'::text as reason, a.id as ref, a.starts_at as at,
           m.display_name as label, null::bigint as amount, null::int as n1, null::int as n2, 1 as ord
      from public.appointments a
      join public.clinic_members m on m.id = a.doctor_member_id
     where a.clinic_id = p_clinic and a.status = 'gelmedi' and a.patient_id is not null
       and a.starts_at >= now() - interval '7 days'
       and not exists (select 1 from public.appointments f where f.patient_id = a.patient_id
                         and f.starts_at > now() and f.status in ('bekliyor', 'onaylandi'))
    union all
    -- Hekimin istediği sonraki seans için randevu verilmemiş (hasta çıkış yaptı ya da gün geçti)
    select n.patient_id, 'sonraki', n.id, n.created_at, n.procedure, null, n.after_days, n.duration_min, 1
      from public.next_visits n
      left join public.appointments a on a.id = n.from_appointment
     where n.clinic_id = p_clinic and n.booked_at is null and n.cancelled_at is null
       and (a.checked_out_at is not null or (n.created_at at time zone v_tz)::date < v_today)
       and not exists (select 1 from public.appointments f where f.patient_id = n.patient_id
                         and f.starts_at > now() and f.status in ('bekliyor', 'onaylandi'))
    union all
    -- Çekim, implant, cerrahi sonrası ertesi gün (son 3 gün)
    select t.patient_id, 'sonrasi', t.id, t.completed_at, t.procedure || coalesce(' · ' || t.tooth, ''),
           null, null, null, 2
      from public.treatments t
     where t.clinic_id = p_clinic and t.status = 'tamamlandi' and t.kind in ('cekim', 'implant', 'cerrahi')
       and t.completed_at is not null
       and (t.completed_at at time zone v_tz)::date between v_today - 3 and v_today - 1
    union all
    -- Geciken taksit (3 günden fazla)
    select s.patient_id, 'taksit', s.id, s.due_date::timestamptz, s.plan_title,
           (s.amount - s.paid)::bigint, s.seq, s.count, 3
      from public.installment_status s
     where s.clinic_id = p_clinic and s.status in ('gecikti', 'kismi') and s.due_date < v_today - 3
    union all
    -- Yarım kalan uygulanan plan, ileri randevusu yok
    select p.patient_id, 'yarim', p.id, p.created_at, p.title, null,
           (select count(*)::int from public.treatments x where x.plan_id = p.id and x.status = 'tamamlandi'),
           (select count(*)::int from public.treatments x where x.plan_id = p.id), 4
      from public.treatment_plans p
     where p.clinic_id = p_clinic and p.is_active
       and exists (select 1 from public.treatments x where x.plan_id = p.id and x.status = 'tamamlandi')
       and exists (select 1 from public.treatments x where x.plan_id = p.id and x.status <> 'tamamlandi')
       and not exists (select 1 from public.appointments f where f.patient_id = p.patient_id
                         and f.starts_at > now() and f.status in ('bekliyor', 'onaylandi'))
       and not exists (select 1 from public.next_visits n where n.patient_id = p.patient_id
                         and n.booked_at is null and n.cancelled_at is null)
    union all
    -- Kontrol zamanı gelen
    select r.patient_id, 'kontrol', null::uuid, r.last_visit::timestamptz, null, null, null, null, 5
      from public.recall_due(p_clinic) r
  ),
  logs as (
    select c.pid, c.reason, c.ref,
           count(l.id)::int as attempts,
           (array_agg(l.outcome order by l.created_at desc))[1] as last_outcome,
           max(l.created_at) as last_at,
           (array_agg(l.callback_on order by l.created_at desc))[1] as callback_on
      from cand c
      left join public.call_logs l on l.clinic_id = p_clinic and l.patient_id = c.pid and l.reason = c.reason
           and l.ref_id is not distinct from c.ref
           and (c.ref is not null or l.created_at > now() - interval '30 days')
     group by c.pid, c.reason, c.ref
  )
  select c.pid, p.first_name || ' ' || p.last_name, p.phone, c.reason, c.ref, c.at, c.label, c.amount, c.n1, c.n2,
         coalesce(g.attempts, 0), g.last_outcome
    from cand c
    join public.patients p on p.id = c.pid and p.archived_at is null
    left join logs g on g.pid = c.pid and g.reason = c.reason and g.ref is not distinct from c.ref
   where coalesce(g.last_outcome, '') not in ('randevu', 'istemiyor')
     and (g.last_outcome = 'ulasilamadi' and (g.last_at at time zone v_tz)::date = v_today) is not true
     and (g.last_outcome = 'sonra' and g.callback_on > v_today) is not true
   order by c.ord, c.at desc;
end;
$$;


revoke execute on function public.set_next_visit(uuid, text, int, int, text),
  public.cancel_next_visit(uuid, text) from public, anon;
grant execute on function public.set_next_visit(uuid, text, int, int, text),
  public.cancel_next_visit(uuid, text) to authenticated;
revoke execute on all functions in schema private from public, anon;
