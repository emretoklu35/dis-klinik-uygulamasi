-- =============================================================================
-- Fiyat tarifeleri ve anlaşmalı kurumlar (Aşama 1)
--
--   * TDB tarifesi (tariffs + tariff_items) tüm kliniklere ortak, salt okunur bir başvuru
--     verisidir. Her yıl yeni bir tarife yürürlük tarihiyle eklenir; "güncel tarife",
--     yürürlük tarihi bugüne kadar olan en yeni tarifedir. Tutarlar KDV dahil, kuruş.
--   * Anlaşmalı kurum (institutions) fiyatını iki yoldan birinden alır:
--       tdb    → güncel TDB tarifesi, istenirse yüzde indirimli
--       klinik → kliniğin kendi fiyat listesi, istenirse yüzde indirimli
--     Sonuç 5 ya da 10 TL'ye yuvarlanabilir.
--   * Hastanın anlaşmalı kurumu, poliçe/kart numarası ve geçerlilik sonu tutulur.
--   * Tedavideki ücret yazıldığı andaki tutardır (anlık görüntü). Hangi kurumdan ve hangi
--     TDB kodundan geldiği de saklanır; tarife ya da kurum değişse de eski kayıtlar değişmez.
--   * Kurum değişince açık plandaki "planlandı" işlemler istenirse yeniden fiyatlanır
--     (reprice_open_treatments). Kilitli ya da imzalanmış planlara dokunulmaz.
-- =============================================================================

-- ---------------------------------------------------------------- Tarifeler
create table public.tariffs (
  id          uuid primary key default gen_random_uuid(),
  code        text not null check (code in ('TDB')),
  year        integer not null check (year between 2000 and 2100),
  title       text not null,
  valid_from  date not null,
  unique (code, year)
);

create table public.tariff_items (
  tariff_id   uuid not null references public.tariffs (id) on delete cascade,
  code        text not null check (code ~ '^[0-9]+-[0-9]+$'),
  section     smallint not null,
  name        text not null check (length(trim(name)) > 0),
  -- KDV dahil tutar (kuruş); uygulamadaki tüm fiyatlar KDV dahildir
  amount      integer not null check (amount > 0),
  -- KDV hariç tutar (kuruş), yalnızca raporlama için
  amount_ex   integer not null check (amount_ex > 0),
  -- Fiyatın birimi: diş başına tutar birden çok dişte dişe göre çarpılır
  unit        text not null check (unit in ('dis', 'kanal', 'seans', 'cene', 'islem')),
  note        text,
  sort        integer not null,
  primary key (tariff_id, code)
);

alter table public.tariffs enable row level security;
alter table public.tariff_items enable row level security;
grant select on public.tariffs, public.tariff_items to authenticated;
create policy "tarife okuma" on public.tariffs for select to authenticated using (true);
create policy "tarife kalemi okuma" on public.tariff_items for select to authenticated using (true);

-- Verilen gündeki güncel tarife
create function public.current_tariff(p_code text default 'TDB', p_on date default current_date)
returns uuid
language sql stable security invoker set search_path = ''
as $$
  select id from public.tariffs
   where code = p_code and valid_from <= p_on
   order by valid_from desc
   limit 1;
$$;
revoke execute on function public.current_tariff(text, date) from public, anon;
grant execute on function public.current_tariff(text, date) to authenticated;

-- Klinik fiyat kalemi ile TDB kodu eşleştirmesi (isteğe bağlı)
alter table public.price_list_items
  add column tdb_code text check (tdb_code is null or tdb_code ~ '^[0-9]+-[0-9]+$');
grant insert (tdb_code), update (tdb_code) on public.price_list_items to authenticated;

-- ---------------------------------------------------------------- Kurumlar
create table public.institutions (
  id            uuid primary key default gen_random_uuid(),
  clinic_id     uuid not null references public.clinics (id),
  name          text not null check (length(trim(name)) > 0),
  base          text not null check (base in ('tdb', 'klinik')),
  discount_pct  numeric(5, 2) not null default 0 check (discount_pct >= 0 and discount_pct < 100),
  -- Yuvarlama adımı (kuruş): 0 yok, 500 = 5 TL, 1000 = 10 TL
  round_to      integer not null default 0 check (round_to in (0, 500, 1000)),
  ends_on       date,
  note          text,
  active        boolean not null default true,
  created_by    uuid references auth.users (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (clinic_id, id)
);
create unique index institutions_name_uniq on public.institutions (clinic_id, lower(trim(name)));
create trigger institutions_touch before update on public.institutions
  for each row execute function private.touch_updated_at();

alter table public.institutions enable row level security;
grant select on public.institutions to authenticated;
grant insert (clinic_id, name, base, discount_pct, round_to, ends_on, note, active),
      update (name, base, discount_pct, round_to, ends_on, note, active)
  on public.institutions to authenticated;
-- Hastayı görebilen kurum adını görür; kurumları fiyat yetkisi olan tanımlar.
create policy "kurum okuma" on public.institutions for select to authenticated
  using (clinic_id in (select private.clinics_with('hasta.temel.oku'))
         or clinic_id in (select private.clinics_with('odeme.oku')));
create policy "kurum ekleme" on public.institutions for insert to authenticated
  with check (clinic_id in (select private.clinics_with('fiyat.yaz')));
create policy "kurum guncelleme" on public.institutions for update to authenticated
  using (clinic_id in (select private.clinics_with('fiyat.yaz')))
  with check (clinic_id in (select private.clinics_with('fiyat.yaz')));

-- Hastanın kurumu
alter table public.patients
  add column institution_id uuid,
  add column policy_no text check (policy_no is null or length(trim(policy_no)) > 0),
  add column policy_ends_on date,
  add foreign key (clinic_id, institution_id) references public.institutions (clinic_id, id);
create index patients_institution_idx on public.patients (institution_id) where institution_id is not null;
grant select (institution_id, policy_no, policy_ends_on),
      insert (institution_id, policy_no, policy_ends_on),
      update (institution_id, policy_no, policy_ends_on)
  on public.patients to authenticated;

-- Tedavideki ücretin kaynağı (anlık görüntü)
alter table public.treatments
  add column institution_id uuid,
  add column tdb_code text check (tdb_code is null or tdb_code ~ '^[0-9]+-[0-9]+$'),
  add foreign key (clinic_id, institution_id) references public.institutions (clinic_id, id);
grant insert (institution_id, tdb_code), update (institution_id, tdb_code)
  on public.treatments to authenticated;

-- ---------------------------------------------------------------- Fiyat kuralı
-- İndirim ve yuvarlama. İstemcideki applyInstitutionRule ile aynı sonucu verir.
create function public.institution_rule(p_amount integer, p_discount numeric, p_round integer)
returns integer
language sql immutable set search_path = ''
as $$
  select case
           when p_round > 0 then (round(round(p_amount * (100 - p_discount) / 100.0) / p_round) * p_round)::integer
           else round(p_amount * (100 - p_discount) / 100.0)::integer
         end;
$$;
revoke execute on function public.institution_rule(integer, numeric, integer) from public, anon;
grant execute on function public.institution_rule(integer, numeric, integer) to authenticated;

-- Diş sayısı ("36, 37" → 2); diş yoksa 1. İstemcideki toothCount ile aynı.
create function private.tooth_count(p_tooth text)
returns integer
language sql immutable set search_path = ''
as $$
  select greatest(1, (select count(*)::integer
                        from regexp_split_to_table(coalesce(p_tooth, ''), '[,[:space:]]+') x
                       where x <> ''));
$$;

-- Kurumlu hastanın bir işleminin birim fiyatı. TDB kodu yoksa (ya da kurum klinik fiyatına
-- bağlıysa) klinik fiyat kalemi esas alınır. Hiçbiri yoksa satır dönmez.
-- per_tooth: fiyat TDB'den geldi ve kalemin birimi diş; tutar diş sayısıyla çarpılır
-- (kliniğin kendi fiyatları girildiği tutarla kalır).
create function private.institution_price(
  p_inst public.institutions, p_item uuid, p_tdb_code text, p_on date)
returns table (amount integer, tdb_code text, per_tooth boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_code text;
  v_tdb integer;
  v_unit text;
  v_list integer;
  v_item_code text;
begin
  select i.amount, i.tdb_code into v_list, v_item_code
    from public.price_list_items i
   where i.id = p_item and i.clinic_id = p_inst.clinic_id and i.active;
  v_code := coalesce(p_tdb_code, v_item_code);
  if p_inst.base = 'tdb' and v_code is not null then
    select ti.amount, ti.unit into v_tdb, v_unit from public.tariff_items ti
     where ti.tariff_id = public.current_tariff('TDB', p_on) and ti.code = v_code;
    if v_tdb is not null then
      return query select public.institution_rule(v_tdb, p_inst.discount_pct, p_inst.round_to),
                          v_code, v_unit = 'dis';
      return;
    end if;
  end if;
  if v_list is null then
    return;
  end if;
  if p_inst.base = 'klinik' then
    return query select public.institution_rule(v_list, p_inst.discount_pct, p_inst.round_to), v_code, false;
  else
    -- TDB karşılığı olmayan işlem: klinik fiyatı indirimsiz
    return query select v_list, null::text, false;
  end if;
end;
$$;

-- Hastanın açık planlarındaki "planlandı" işlemleri hastanın güncel kurumuna göre yeniden
-- fiyatlar. Kilitli ya da hasta onayı (imza) alınmış planlara dokunmaz. Elle girilmiş
-- (fiyat kalemi ve TDB kodu olmayan) işlemler olduğu gibi kalır. Değişen işlem sayısını döner.
create function public.reprice_open_treatments(p_patient uuid)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  v_patient public.patients%rowtype;
  v_inst public.institutions%rowtype;
  r record;
  v_amount integer;
  v_code text;
  v_count integer := 0;
begin
  select * into v_patient from public.patients where id = p_patient;
  if not found then
    raise exception 'Hasta bulunamadı.' using errcode = 'P0002';
  end if;
  if v_patient.clinic_id not in (select private.clinics_with('tedavi.yaz'))
     or v_patient.clinic_id not in (select private.clinics_with('odeme.oku')) then
    raise exception 'İşlem fiyatlarını güncelleme yetkiniz yok.' using errcode = '42501';
  end if;
  if v_patient.institution_id is not null then
    select * into v_inst from public.institutions where id = v_patient.institution_id;
  end if;

  for r in
    select t.id, t.amount, t.price_item_id, t.tdb_code, t.tooth
      from public.treatments t
      join public.treatment_plans p on p.id = t.plan_id
     where t.patient_id = p_patient
       and t.status = 'planlandi'
       and p.locked_at is null
       and not exists (select 1 from public.treatment_plan_approvals a where a.plan_id = p.id)
       and (t.price_item_id is not null or t.tdb_code is not null)
  loop
    v_amount := null;
    v_code := r.tdb_code;
    if v_inst.id is not null then
      select x.amount * case when x.per_tooth then private.tooth_count(r.tooth) else 1 end, x.tdb_code
        into v_amount, v_code
        from private.institution_price(v_inst, r.price_item_id, r.tdb_code, current_date) x;
    else
      select i.amount into v_amount from public.price_list_items i
       where i.id = r.price_item_id and i.active;
    end if;
    if v_amount is null then
      continue;
    end if;
    update public.treatments
       set amount = v_amount,
           institution_id = v_inst.id,
           tdb_code = coalesce(v_code, r.tdb_code)
     where id = r.id
       and (amount is distinct from v_amount or institution_id is distinct from v_inst.id);
    if found then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.reprice_open_treatments(uuid) from public, anon;
grant execute on function public.reprice_open_treatments(uuid) to authenticated;

-- Kilitli planda ücretin kaynağı da değişmez
create or replace function private.treatments_respect_plan_lock()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.treatment_plans where id = new.plan_id and locked_at is not null) then
      raise exception 'Kilitli plana işlem eklenemez. Yeni bir plan açın ya da planı kopyalayın.'
        using errcode = '23514';
    end if;
    return new;
  end if;
  if exists (select 1 from public.treatment_plans where id = old.plan_id and locked_at is not null)
     and (new.plan_id is distinct from old.plan_id
          or new.procedure is distinct from old.procedure
          or new.kind is distinct from old.kind
          or new.tooth is distinct from old.tooth
          or new.amount is distinct from old.amount
          or new.price_item_id is distinct from old.price_item_id
          or new.institution_id is distinct from old.institution_id
          or new.tdb_code is distinct from old.tdb_code) then
    raise exception 'Plan kilitli: işlemin adı, türü, dişi ve ücreti değiştirilemez.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Plan kopyalanınca ücretin kaynağı da kopyalanır
create or replace function public.copy_treatment_plan(p_plan uuid, p_title text)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_src public.treatment_plans%rowtype;
  v_member uuid;
  v_new uuid;
begin
  select * into v_src from public.treatment_plans where id = p_plan;
  if not found then
    raise exception 'Tedavi planı bulunamadı.' using errcode = 'P0002';
  end if;
  select m.id into v_member from public.clinic_members m
   where m.clinic_id = v_src.clinic_id and m.user_id = auth.uid() and m.status = 'aktif';
  insert into public.treatment_plans (clinic_id, patient_id, title, doctor_member_id, is_active)
  values (v_src.clinic_id, v_src.patient_id, trim(p_title), coalesce(v_member, v_src.doctor_member_id), false)
  returning id into v_new;
  insert into public.treatments
    (clinic_id, patient_id, doctor_member_id, performed_on, procedure, kind, tooth, status, note,
     plan_id, amount, price_item_id, institution_id, tdb_code)
  select clinic_id, patient_id, doctor_member_id, current_date, procedure, kind, tooth, 'planlandi', note,
         v_new, amount, price_item_id, institution_id, tdb_code
    from public.treatments where plan_id = p_plan
   order by performed_on, created_at;
  return v_new;
end;
$$;

-- Seans kapatma, "Bugün yapılan başka işlem":
--  - Ücretin kaynağı (fiyat kalemi, kurum, TDB kodu) ve ücretin kendisi işleme yazılır.
--    Önceden ücret yalnızca borçta kalıyor, işlem proformada ücretsiz görünüyordu.
--  - Borcu artık tamamlanma tetikleyicisi yazar. Önceden close_visit de yazıyordu; tetikleyici
--    hemen çalışsaydı aynı işleme iki borç düşerdi.
--  - Plandaki ücretsiz işleme seansta yazılan borç (charges): kurum fiyatıysa
--    "Anlaşmalı kurum fiyatı" notu düşülür (liste fiyatı ≠ tutar ise not zorunlu).
-- Gerisi aynıdır.
CREATE OR REPLACE FUNCTION public.close_visit(p_appointment uuid, p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_appt     public.appointments%rowtype;
  v_day      date;
  v_tid      uuid;
  v_note_id  uuid;
  v_item     jsonb;
  v_teeth    smallint[];
  v_summary  jsonb := '{"treatments": [], "stock": []}'::jsonb;
  v_name     text;
  v_unit     text;
  v_body     text;
begin
  select * into v_appt from public.appointments where id = p_appointment;
  if not found then
    raise exception 'Randevu bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_appt.clinic_id, 'seans.kapat') then
    raise exception 'Seansı yalnızca hekim kapatabilir.' using errcode = '42501';
  end if;
  if v_appt.status in ('iptal', 'gelmedi') then
    raise exception 'İptal edilmiş ya da gelinmemiş randevunun seansı kapatılamaz.' using errcode = '23514';
  end if;
  if exists (select 1 from public.patient_notes n
             where n.appointment_id = v_appt.id and n.template = 'seans' and n.parent_id is null) then
    raise exception 'Bu seans zaten kapatılmış.' using errcode = '23514';
  end if;

  select (v_appt.starts_at at time zone c.timezone)::date into v_day
    from public.clinics c where c.id = v_appt.clinic_id;

  -- 1) Plandaki tedaviler tamamlandı
  for v_tid in select (jsonb_array_elements_text(coalesce(p -> 'done_treatment_ids', '[]')))::uuid loop
    -- Tamamlanma tarihi seans günüdür
    update public.treatments set status = 'tamamlandi', performed_on = v_day
     where id = v_tid and patient_id = v_appt.patient_id
     returning procedure, tooth into v_name, v_unit;
    if not found then
      raise exception 'Tedavi bulunamadı.' using errcode = '23514';
    end if;
    v_summary := jsonb_set(v_summary, '{treatments}', (v_summary -> 'treatments') ||
                 jsonb_build_object('procedure', v_name, 'tooth', v_unit));
  end loop;

  -- 2) Bugün yapılan yeni tedaviler (+ ücret)
  for v_item in select * from jsonb_array_elements(coalesce(p -> 'new_treatments', '[]')) loop
    insert into public.treatments (clinic_id, patient_id, doctor_member_id, performed_on, procedure, tooth, status,
                                   amount, price_item_id, institution_id, tdb_code)
    values (v_appt.clinic_id, v_appt.patient_id, v_appt.doctor_member_id, v_day,
            trim(v_item ->> 'procedure'), nullif(trim(coalesce(v_item ->> 'tooth', '')), ''), 'tamamlandi',
            nullif(v_item ->> 'amount', '')::integer,
            nullif(v_item ->> 'price_item_id', '')::uuid,
            nullif(v_item ->> 'institution_id', '')::uuid,
            nullif(v_item ->> 'tdb_code', ''))
    returning id into v_tid;
    v_summary := jsonb_set(v_summary, '{treatments}', (v_summary -> 'treatments') ||
                 jsonb_build_object('procedure', trim(v_item ->> 'procedure'), 'tooth', v_item ->> 'tooth'));
    -- Borç, işlemin ücretinden tamamlanma tetikleyicisiyle yazılır (tek yerden)
  end loop;

  -- 3) Plandaki tedavilerin ücretleri
  for v_item in select * from jsonb_array_elements(coalesce(p -> 'charges', '[]')) loop
    insert into public.patient_charges (clinic_id, patient_id, price_item_id, treatment_id, description, tooth, amount,
                                        adjust_note)
    values (v_appt.clinic_id, v_appt.patient_id, (v_item ->> 'price_item_id')::uuid,
            (v_item ->> 'treatment_id')::uuid, trim(v_item ->> 'description'),
            nullif(trim(coalesce(v_item ->> 'tooth', '')), ''), (v_item ->> 'amount')::integer,
            case when nullif(v_item ->> 'institution_id', '') is not null then 'Anlaşmalı kurum fiyatı' end);
  end loop;

  -- 4) Kullanılan malzemeler (hasta ve seansla birlikte)
  for v_item in select * from jsonb_array_elements(coalesce(p -> 'stock', '[]')) loop
    if coalesce((v_item ->> 'quantity')::integer, 0) <= 0 then
      raise exception 'Kullanılan miktar sıfırdan büyük olmalı.' using errcode = '23514';
    end if;
    insert into public.stock_movements (clinic_id, item_id, kind, quantity, lot_no, patient_id, appointment_id)
    values (v_appt.clinic_id, (v_item ->> 'item_id')::uuid, 'kullanim', -(v_item ->> 'quantity')::integer,
            v_item ->> 'lot_no', v_appt.patient_id, v_appt.id);
    select name, unit into v_name, v_unit from public.stock_items where id = (v_item ->> 'item_id')::uuid;
    v_summary := jsonb_set(v_summary, '{stock}', (v_summary -> 'stock') ||
                 jsonb_build_object('name', v_name, 'quantity', (v_item ->> 'quantity')::integer,
                                    'unit', v_unit, 'lot_no', v_item ->> 'lot_no'));
  end loop;

  -- 5) Seans notu (klinik)
  select coalesce(array_agg(x::smallint), '{}') into v_teeth
    from jsonb_array_elements_text(coalesce(p -> 'note' -> 'teeth', '[]')) x;
  v_body := nullif(trim(coalesce(p -> 'note' ->> 'body', '')), '');
  if v_body is null then
    v_body := 'Seans tamamlandı.';
  end if;
  if p -> 'follow_up' is not null and jsonb_typeof(p -> 'follow_up') = 'object' then
    v_summary := v_summary || jsonb_build_object('follow_up', (p -> 'follow_up') - 'task_title');
  end if;
  insert into public.patient_notes (clinic_id, patient_id, kind, body, teeth, important, template, data, appointment_id)
  values (v_appt.clinic_id, v_appt.patient_id, 'klinik', v_body, v_teeth,
          coalesce((p -> 'note' ->> 'important')::boolean, false), 'seans', v_summary, v_appt.id)
  returning id into v_note_id;

  -- 6) Takip görevi
  if p -> 'follow_up' is not null and jsonb_typeof(p -> 'follow_up') = 'object'
     and length(trim(coalesce(p -> 'follow_up' ->> 'title', ''))) > 0 then
    insert into public.tasks (clinic_id, title, due_date, priority)
    -- Görev başlığında hasta adı olabilir (görev listesinde kimin için olduğu görünsün)
    values (v_appt.clinic_id, trim(coalesce(p -> 'follow_up' ->> 'task_title', p -> 'follow_up' ->> 'title')),
            nullif(p -> 'follow_up' ->> 'due_date', '')::date, 'normal');
  end if;

  -- 7) Randevu tamamlandı
  update public.appointments set status = 'tamamlandi' where id = v_appt.id;

  return v_note_id;
end;
$function$;

-- Tamamlanan işlemin borcu: kurum fiyatıysa notu "Anlaşmalı kurum fiyatı" olur. Gerisi aynıdır.
CREATE OR REPLACE FUNCTION private.treatments_charge_on_completion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t public.treatments%rowtype;
  v_item uuid;
begin
  select * into v_t from public.treatments where id = new.id;
  if v_t.status <> 'tamamlandi' or v_t.amount is null then
    return null;
  end if;
  if exists (select 1 from public.patient_charges c
              where c.treatment_id = v_t.id and c.cancelled_at is null) then
    return null;
  end if;
  -- Fiyat kalemi kullanımdan kaldırıldıysa borç kalemsiz girilir
  select i.id into v_item from public.price_list_items i
   where i.id = v_t.price_item_id and i.clinic_id = v_t.clinic_id and i.active;
  insert into public.patient_charges
    (clinic_id, patient_id, price_item_id, treatment_id, description, tooth, amount, adjust_note)
  values
    (v_t.clinic_id, v_t.patient_id, v_item, v_t.id, v_t.procedure, v_t.tooth, v_t.amount,
     case when v_item is not null then
       case when v_t.institution_id is not null then 'Anlaşmalı kurum fiyatı' else 'Tedavi planındaki ücret' end
     end);
  return null;
end;
$function$;
