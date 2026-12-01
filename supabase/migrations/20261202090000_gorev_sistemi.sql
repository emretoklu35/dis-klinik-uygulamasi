-- =============================================================================
-- Görev sistemi
--   1) Görev kuralı: Sahip/Yönetici herkese, hekim asistan ve resepsiyona görev verir;
--      diğerleri yalnızca kendine. Tamamlayan: görevin sahibi ya da yönetim.
--      Düzenleyen/silen: görevi veren ya da yönetim. (Tetikleyiciyle uygulanır.)
--   2) Kontroller: tekrar eden rutinler (açılış, kapanış, sterilizasyon, bakım) ve kayıtları.
--      "Kaldı" sonucu yönetime kendiliğinden görev açar.
--   3) Aranacaklar: gelmeyen, tedavi sonrası, kontrol zamanı, geciken taksit, yarım plan.
--      Arama sonuçları kaydedilir; listeyi sistem üretir.
-- =============================================================================

-- 1) Görevler -----------------------------------------------------------------------------
alter table public.tasks
  add column patient_id     uuid,
  add column assigned_by    uuid,
  add column done_by_member uuid,
  add column note           text check (note is null or length(note) <= 1000),
  add column source         text not null default 'elle' check (source in ('elle', 'kontrol', 'sistem')),
  add foreign key (clinic_id, patient_id) references public.patients (clinic_id, id),
  add foreign key (clinic_id, assigned_by) references public.clinic_members (clinic_id, id),
  add foreign key (clinic_id, done_by_member) references public.clinic_members (clinic_id, id);
create index tasks_assignee_idx on public.tasks (assignee_member_id, done_at);
create index tasks_patient_idx on public.tasks (patient_id) where patient_id is not null;

grant insert (patient_id, note), update (patient_id, note) on public.tasks to authenticated;

-- Görev seviyesi: 1 yönetim, 2 hekim, 3 ekip
create function private.task_level(p_member uuid)
returns int
language sql stable security definer set search_path = ''
as $$
  select case
    when private.member_has_role(p_member, 'sahip') or private.member_has_role(p_member, 'yonetici') then 1
    when private.member_has_role(p_member, 'hekim') then 2
    else 3 end
$$;

-- p_from, p_to'ya görev verebilir mi?
create function private.can_assign(p_from uuid, p_to uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_from = p_to
      or private.task_level(p_from) = 1
      or (private.task_level(p_from) = 2
          and (private.member_has_role(p_to, 'asistan') or private.member_has_role(p_to, 'resepsiyonist'))
          and private.task_level(p_to) = 3)
$$;

-- Bir üyenin rolleri belirli bir izni veriyor mu?
create function private.member_can(p_member uuid, p_perm text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.member_roles r
                 join public.role_permissions rp on rp.role = r.role
                 where r.member_id = p_member and rp.permission = p_perm)
$$;

-- Sistem görevleri (ör. başarısız kontrol) kuralı atlar; yalnızca sunucu fonksiyonları açar.
create function private.task_rules()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_me     uuid;
  v_system boolean := coalesce(current_setting('dentumi.system_task', true), '') = 'on';
  v_mgr    boolean;
begin
  if v_system then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  v_me := private.current_member(coalesce(new.clinic_id, old.clinic_id));
  if v_me is null then
    if tg_op = 'DELETE' then return old; end if;
    return new; -- servis rolü / kiosk
  end if;
  v_mgr := private.task_level(v_me) = 1;

  if tg_op = 'INSERT' then
    new.assigned_by := v_me;
    if new.assignee_member_id is not null and not private.can_assign(v_me, new.assignee_member_id) then
      raise exception 'Bu kişiye görev veremezsiniz.' using errcode = '42501';
    end if;
    if new.patient_id is not null and new.assignee_member_id is not null
       and not private.member_can(new.assignee_member_id, 'hasta.temel.oku') then
      raise exception 'Bu kişi hasta bilgilerini göremediği için hastaya bağlı görev verilemez.' using errcode = '42501';
    end if;
    new.source := 'elle';
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not (v_mgr or old.assigned_by = v_me or (old.assigned_by is null and old.assignee_member_id is null)) then
      raise exception 'Bu görevi yalnızca veren kişi ya da yönetim silebilir.' using errcode = '42501';
    end if;
    return old;
  end if;

  -- UPDATE
  new.assigned_by := old.assigned_by;
  new.source := old.source;
  if (new.title, new.due_date, new.priority, new.note, new.patient_id, new.assignee_member_id)
     is distinct from (old.title, old.due_date, old.priority, old.note, old.patient_id, old.assignee_member_id) then
    if not (v_mgr or old.assigned_by = v_me or (old.assigned_by is null and old.assignee_member_id is null)) then
      raise exception 'Bu görevi yalnızca veren kişi ya da yönetim değiştirebilir.' using errcode = '42501';
    end if;
    if new.assignee_member_id is distinct from old.assignee_member_id and new.assignee_member_id is not null
       and not private.can_assign(v_me, new.assignee_member_id) then
      raise exception 'Bu kişiye görev veremezsiniz.' using errcode = '42501';
    end if;
  end if;
  if new.done_at is distinct from old.done_at then
    if not (v_mgr or old.assignee_member_id is null or old.assignee_member_id = v_me) then
      raise exception 'Bu görevi yalnızca atandığı kişi tamamlayabilir.' using errcode = '42501';
    end if;
    new.done_by_member := case when new.done_at is null then null else v_me end;
  end if;
  return new;
end;
$$;
create trigger tasks_rules before insert or update or delete on public.tasks
  for each row execute function private.task_rules();

-- Görevi verilebilecek kişiler (Kime? listesi)
create function public.task_assignees(p_clinic uuid)
returns table (member_id uuid, display_name text, roles text[], level int, is_me boolean)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.display_name,
         (select array_agg(r.role::text order by r.role) from public.member_roles r where r.member_id = m.id),
         private.task_level(m.id), m.id = private.current_member(p_clinic)
    from public.clinic_members m
   where m.clinic_id = p_clinic and m.status = 'aktif'
     and private.has_permission(p_clinic, 'gorev.yaz')
     and private.member_can(m.id, 'gorev.oku')
     and private.can_assign(private.current_member(p_clinic), m.id)
   order by private.task_level(m.id), m.display_name
$$;

-- 2) Kontroller ---------------------------------------------------------------------------
create table public.check_routines (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null references public.clinics (id),
  title        text not null check (length(trim(title)) between 1 and 120),
  grp          text not null check (grp in ('acilis', 'kapanis', 'kontrol')),
  freq         text not null check (freq in ('gunluk', 'haftalik', 'aylik')),
  weekday      smallint check (weekday between 1 and 7),
  monthday     smallint check (monthday between 1 and 31),
  role         public.clinic_role not null default 'asistan',
  needs_result boolean not null default false,
  active       boolean not null default true,
  sort         int not null default 0,
  created_at   timestamptz not null default now(),
  unique (clinic_id, id),
  check (freq <> 'haftalik' or weekday is not null),
  check (freq <> 'aylik' or monthday is not null)
);
alter table public.check_routines enable row level security;
grant select on public.check_routines to authenticated;
create policy "rutin okuma" on public.check_routines for select to authenticated
  using (clinic_id in (select private.clinics_with('gorev.oku')));

create table public.check_logs (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null,
  routine_id  uuid not null,
  day         date not null,
  result      text not null check (result in ('yapildi', 'gecti', 'kaldi')),
  lot         text check (lot is null or length(lot) <= 60),
  note        text check (note is null or length(note) <= 500),
  done_by     uuid not null,
  done_at     timestamptz not null default now(),
  unique (routine_id, day),
  foreign key (clinic_id, routine_id) references public.check_routines (clinic_id, id),
  foreign key (clinic_id, done_by) references public.clinic_members (clinic_id, id)
);
create index check_logs_day_idx on public.check_logs (clinic_id, day);
alter table public.check_logs enable row level security;
grant select on public.check_logs to authenticated;
create policy "kontrol kaydi okuma" on public.check_logs for select to authenticated
  using (clinic_id in (select private.clinics_with('gorev.oku')));

-- Rutin o gün yapılacak mı?
create function private.routine_due(p_freq text, p_weekday smallint, p_monthday smallint, p_day date, p_workdays smallint[])
returns boolean
language sql immutable set search_path = ''
as $$
  select case p_freq
    when 'gunluk' then extract(isodow from p_day)::smallint = any (p_workdays)
    when 'haftalik' then extract(isodow from p_day)::smallint = p_weekday
    else extract(day from p_day)::int = least(p_monthday::int,
           extract(day from (date_trunc('month', p_day) + interval '1 month - 1 day'))::int)
  end
$$;

-- Bir günün kontrolleri (kimin olduğu bilgisiyle)
create function public.day_checks(p_clinic uuid, p_day date)
returns table (
  routine_id uuid, title text, grp text, freq text, role public.clinic_role, needs_result boolean,
  is_mine boolean, result text, lot text, note text, done_by_name text, done_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.title, r.grp, r.freq, r.role, r.needs_result,
         private.member_has_role(private.current_member(p_clinic), r.role),
         l.result, l.lot, l.note, m.display_name, l.done_at
    from public.check_routines r
    join public.clinics c on c.id = r.clinic_id
    left join public.check_logs l on l.routine_id = r.id and l.day = p_day
    left join public.clinic_members m on m.id = l.done_by
   where r.clinic_id = p_clinic and r.active
     and private.has_permission(p_clinic, 'gorev.oku')
     and private.routine_due(r.freq, r.weekday, r.monthday, p_day, c.working_days)
   order by case r.grp when 'acilis' then 0 when 'kontrol' then 1 else 2 end, r.sort, r.title
$$;

-- Kontrol kaydı. "Kaldı" yönetime görev açar.
create function public.log_check(p_routine uuid, p_day date, p_result text, p_lot text, p_note text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  r      public.check_routines;
  v_me   uuid;
  v_id   uuid;
  v_mgr  uuid;
begin
  select * into r from public.check_routines where id = p_routine;
  if r.id is null then raise exception 'Kontrol bulunamadı.' using errcode = 'P0002'; end if;
  v_me := private.current_member(r.clinic_id);
  if v_me is null or not private.has_permission(r.clinic_id, 'gorev.yaz')
     or not (private.member_has_role(v_me, r.role) or private.task_level(v_me) = 1) then
    raise exception 'Bu kontrolü kaydetme yetkiniz yok.' using errcode = '42501';
  end if;
  if p_day > (now() at time zone (select timezone from public.clinics where id = r.clinic_id))::date
     or p_day < (now() at time zone (select timezone from public.clinics where id = r.clinic_id))::date - 7 then
    raise exception 'Yalnızca son 7 günün kontrolleri kaydedilebilir.' using errcode = '23514';
  end if;
  if p_result not in ('yapildi', 'gecti', 'kaldi') or (r.needs_result and p_result = 'yapildi')
     or (not r.needs_result and p_result <> 'yapildi') then
    raise exception 'Geçersiz kontrol sonucu.' using errcode = '23514';
  end if;

  insert into public.check_logs (clinic_id, routine_id, day, result, lot, note, done_by)
  values (r.clinic_id, r.id, p_day, p_result, nullif(trim(p_lot), ''), nullif(trim(p_note), ''), v_me)
  returning id into v_id;

  if p_result = 'kaldi' then
    select m.id into v_mgr from public.clinic_members m
     where m.clinic_id = r.clinic_id and m.status = 'aktif'
       and (private.member_has_role(m.id, 'yonetici') or private.member_has_role(m.id, 'sahip'))
     order by private.member_has_role(m.id, 'yonetici') desc, m.created_at
     limit 1;
    perform set_config('dentumi.system_task', 'on', true);
    insert into public.tasks (clinic_id, title, due_date, priority, assignee_member_id, assigned_by, note, source)
    values (r.clinic_id, 'Kontrol başarısız: ' || r.title, p_day, 'yuksek', v_mgr, v_me,
            'Kaydeden: ' || private.member_name(r.clinic_id) || coalesce(' · lot ' || nullif(trim(p_lot), ''), '')
              || coalesce(' · ' || nullif(trim(p_note), ''), ''),
            'kontrol');
    perform set_config('dentumi.system_task', 'off', true);
  end if;
  return v_id;
end;
$$;

-- Aynı gün içinde kaydı geri al (kaydeden ya da yönetim)
create function public.undo_check(p_routine uuid, p_day date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  l    public.check_logs;
  v_me uuid;
begin
  select * into l from public.check_logs where routine_id = p_routine and day = p_day;
  if l.id is null then return; end if;
  v_me := private.current_member(l.clinic_id);
  if v_me is null or not (l.done_by = v_me or private.task_level(v_me) = 1) then
    raise exception 'Bu kaydı geri alamazsınız.' using errcode = '42501';
  end if;
  if l.done_at < now() - interval '12 hours' then
    raise exception 'Eski kayıtlar geri alınamaz.' using errcode = '23514';
  end if;
  delete from public.check_logs where id = l.id;
end;
$$;

-- Rutin aç/kapat (yönetim)
create function public.set_routine_active(p_routine uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_clinic uuid;
begin
  select clinic_id into v_clinic from public.check_routines where id = p_routine;
  if v_clinic is null or private.task_level(private.current_member(v_clinic)) <> 1 then
    raise exception 'Rutinleri yalnızca yönetim değiştirebilir.' using errcode = '42501';
  end if;
  update public.check_routines set active = p_active where id = p_routine;
end;
$$;

-- Yönetici kontrol takvimi
create function public.check_calendar(p_clinic uuid, p_from date, p_to date)
returns table (routine_id uuid, title text, freq text, day date, due boolean, result text, done_by_name text)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.title, r.freq, d::date,
         private.routine_due(r.freq, r.weekday, r.monthday, d::date, c.working_days),
         l.result, m.display_name
    from public.check_routines r
    join public.clinics c on c.id = r.clinic_id
    cross join generate_series(p_from, p_to, interval '1 day') d
    left join public.check_logs l on l.routine_id = r.id and l.day = d::date
    left join public.clinic_members m on m.id = l.done_by
   where r.clinic_id = p_clinic and r.active and (r.grp = 'kontrol' or r.needs_result)
     and private.has_permission(p_clinic, 'denetim.oku')
     and p_to - p_from <= 62
   order by r.sort, r.title, d
$$;

-- Yeni kliniğe hazır rutin kütüphanesi (kapalı gelir; yönetim açar)
create function private.seed_routines(p_clinic uuid, p_active boolean)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.check_routines (clinic_id, title, grp, freq, weekday, monthday, needs_result, active, sort)
  values
    (p_clinic, 'Ünitleri aç, su hatlarını 2 dk akıt', 'acilis', 'gunluk', null, null, false, p_active, 10),
    (p_clinic, 'Kompresörün suyunu boşalt', 'acilis', 'gunluk', null, null, false, p_active, 20),
    (p_clinic, 'Otoklav günlük test (Bowie-Dick)', 'acilis', 'gunluk', null, null, true, p_active, 30),
    (p_clinic, 'Steril set sayısını kontrol et', 'acilis', 'gunluk', null, null, false, p_active, 40),
    (p_clinic, 'Günün setlerini hazırla', 'acilis', 'gunluk', null, null, false, p_active, 50),
    (p_clinic, 'Otoklav spor testi', 'kontrol', 'haftalik', 3, null, true, p_active, 10),
    (p_clinic, 'Su hattı dezenfeksiyonu', 'kontrol', 'haftalik', 6, null, false, p_active, 20),
    (p_clinic, 'Aspiratör ve ünit filtreleri', 'kontrol', 'haftalik', 5, null, false, p_active, 30),
    (p_clinic, 'Stok sayımı', 'kontrol', 'haftalik', 5, null, false, p_active, 40),
    (p_clinic, 'Otoklav iç temizliği', 'kontrol', 'aylik', null, 31, false, p_active, 50),
    (p_clinic, 'Son kullanma tarihi kontrolü', 'kontrol', 'aylik', null, 1, false, false, 60),
    (p_clinic, 'Su hatlarını yıka', 'kapanis', 'gunluk', null, null, false, p_active, 10),
    (p_clinic, 'Aspiratörü dezenfektanla çalıştır', 'kapanis', 'gunluk', null, null, false, p_active, 20),
    (p_clinic, 'Yüzeyleri ve tükürük haznesini temizle', 'kapanis', 'gunluk', null, null, false, p_active, 30),
    (p_clinic, 'Cihazları kapat', 'kapanis', 'gunluk', null, null, false, p_active, 40),
    (p_clinic, 'Atıkları ayır (tıbbi, kesici-delici)', 'kapanis', 'gunluk', null, null, false, p_active, 50)
$$;

create function private.clinic_seed_routines()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.seed_routines(new.id, false);
  return new;
end;
$$;
create trigger clinics_seed_routines after insert on public.clinics
  for each row execute function private.clinic_seed_routines();

-- 3) Aranacaklar --------------------------------------------------------------------------
create table public.call_logs (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null references public.clinics (id),
  patient_id  uuid not null,
  reason      text not null check (reason in ('gelmedi', 'sonrasi', 'kontrol', 'taksit', 'yarim')),
  ref_id      uuid,
  outcome     text not null check (outcome in ('randevu', 'ulasilamadi', 'sonra', 'istemiyor')),
  note        text check (note is null or length(note) <= 500),
  callback_on date,
  created_by  uuid not null,
  created_at  timestamptz not null default now(),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id),
  foreign key (clinic_id, created_by) references public.clinic_members (clinic_id, id)
);
create index call_logs_patient_idx on public.call_logs (clinic_id, patient_id, reason);
alter table public.call_logs enable row level security;
grant select on public.call_logs to authenticated;
create policy "arama kaydi okuma" on public.call_logs for select to authenticated
  using (clinic_id in (select private.clinics_with('randevu.yaz')));

create function public.log_call(p_clinic uuid, p_patient uuid, p_reason text, p_ref uuid,
                                p_outcome text, p_note text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.has_permission(p_clinic, 'randevu.yaz') then
    raise exception 'Arama kaydetme yetkiniz yok.' using errcode = '42501';
  end if;
  insert into public.call_logs (clinic_id, patient_id, reason, ref_id, outcome, note, callback_on, created_by)
  values (p_clinic, p_patient, p_reason, p_ref, p_outcome, nullif(trim(p_note), ''),
          case when p_outcome = 'sonra'
               then (now() at time zone (select timezone from public.clinics where id = p_clinic))::date + 2 end,
          private.current_member(p_clinic))
  returning id into v_id;
  return v_id;
end;
$$;

-- Sistemin çıkardığı arama listesi
create function public.call_list(p_clinic uuid)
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

-- Yetkiler ---------------------------------------------------------------------------------
revoke execute on function public.task_assignees(uuid), public.day_checks(uuid, date),
  public.log_check(uuid, date, text, text, text), public.undo_check(uuid, date),
  public.set_routine_active(uuid, boolean), public.check_calendar(uuid, date, date),
  public.log_call(uuid, uuid, text, uuid, text, text), public.call_list(uuid) from public, anon;
grant execute on function public.task_assignees(uuid), public.day_checks(uuid, date),
  public.log_check(uuid, date, text, text, text), public.undo_check(uuid, date),
  public.set_routine_active(uuid, boolean), public.check_calendar(uuid, date, date),
  public.log_call(uuid, uuid, text, uuid, text, text), public.call_list(uuid) to authenticated;
revoke execute on all functions in schema private from public, anon;

-- Mevcut klinikler: rutin kütüphanesi (kapalı)
select private.seed_routines(c.id, false) from public.clinics c
 where c.id <> 'c0000000-0000-4000-8000-000000000001';

-- Demo klinik: rutinler açık, son 14 günün kayıtları, birkaç görev -----------------------------
do $$
declare
  v_clinic uuid := 'c0000000-0000-4000-8000-000000000001';
  v_as uuid := 'b0000000-0000-4000-8000-000000000005';
  v_db uuid := 'b0000000-0000-4000-8000-000000000002';
  v_rs uuid := 'b0000000-0000-4000-8000-000000000004';
  v_yn uuid := 'b0000000-0000-4000-8000-000000000003';
  r record; d date;
begin
  if not exists (select 1 from public.clinics where id = v_clinic) then return; end if;
  perform private.seed_routines(v_clinic, true);
  perform set_config('dentumi.system_task', 'on', true);

  for r in select cr.*, c.working_days from public.check_routines cr join public.clinics c on c.id = cr.clinic_id
            where cr.clinic_id = v_clinic and cr.active loop
    for d in select g::date from generate_series((now() at time zone 'Europe/Istanbul')::date - 30, (now() at time zone 'Europe/Istanbul')::date - 1, interval '1 day') g loop
      continue when not private.routine_due(r.freq, r.weekday, r.monthday, d, r.working_days);
      -- Birkaç atlanan kontrol (takvimde boş görünsün)
      continue when r.title = 'Su hattı dezenfeksiyonu' and d >= (now() at time zone 'Europe/Istanbul')::date - 6;
      continue when r.title = 'Kompresörün suyunu boşalt' and d = (now() at time zone 'Europe/Istanbul')::date - 5;
      insert into public.check_logs (clinic_id, routine_id, day, result, lot, done_by, done_at)
      values (v_clinic, r.id, d,
              case when not r.needs_result then 'yapildi'
                   when r.title like 'Otoklav günlük%' and d = (now() at time zone 'Europe/Istanbul')::date - 10 then 'kaldi'
                   else 'gecti' end,
              case when r.needs_result then '24-1' || extract(day from d)::text end,
              v_as, d + time '08:30');
    end loop;
  end loop;

  insert into public.tasks (clinic_id, title, due_date, priority, assignee_member_id, assigned_by, patient_id, note, source, created_at)
  values
    (v_clinic, 'Kron ölçüsünü laboratuvara gönder', current_date - 1, 'yuksek', v_as, v_db,
     'e0000000-0000-4000-8000-000000000001', 'Zirkonyum kron, renk A2', 'elle', now() - interval '1 day'),
    (v_clinic, 'Yarınki implant için seti hazırla', current_date, 'normal', v_as, v_db,
     'e0000000-0000-4000-8000-000000000002', null, 'elle', now() - interval '3 hours'),
    (v_clinic, '2 hafta sonra kontrol randevusu ver', current_date + 1, 'normal', v_rs, v_db,
     'e0000000-0000-4000-8000-000000000002', null, 'elle', now() - interval '20 hours'),
    (v_clinic, 'Aylık laboratuvar faturalarını kontrol et', current_date + 3, 'normal', v_yn, v_yn,
     null, null, 'elle', now() - interval '2 days');
  perform set_config('dentumi.system_task', 'off', true);
end;
$$;
