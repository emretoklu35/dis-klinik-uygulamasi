-- =============================================================================
-- Düzeltme: paket sınırı eşzamanlı işlemlerde aşılabiliyordu.
--
-- Son boş hekim hakkı için aynı anda iki kişiye hekim rolü verilince iki işlem de sayımı
-- diğerinin kaydını görmeden yapıyor ve ikisi de geçiyordu (senaryo testiyle bulundu).
-- Denetim artık klinik başına bir işlem kilidiyle sırayla çalışır; kilitten sonraki sayım
-- önceki işlemin kaydını görür.
-- =============================================================================

create or replace function private.enforce_seat_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_member uuid;
  v_clinic uuid;
  v_roles  public.clinic_role[];
  v_before text;
  v_after  text;
  v_lim    record;
begin
  if (select auth.uid()) is null then
    return null;
  end if;

  if tg_table_name = 'clinic_members' then
    if not (old.status = 'pasif' and new.status = 'aktif') then
      return null;
    end if;
    v_member := new.id;
    v_clinic := new.clinic_id;
  elsif tg_op = 'INSERT' then
    v_member := new.member_id;
    v_clinic := new.clinic_id;
  else
    v_member := old.member_id;
    v_clinic := old.clinic_id;
  end if;

  if not exists (select 1 from public.clinic_members where id = v_member and status = 'aktif') then
    return null;
  end if;

  -- Aynı klinikte eşzamanlı rol verme/aktif etme sırayla denetlensin (aksi halde iki işlem
  -- aynı boş hakkı görüp ikisi de geçebilir). Kilit işlem bitince kendiliğinden bırakılır.
  perform pg_advisory_xact_lock(hashtextextended('seat_limit:' || v_clinic::text, 0));

  select array_agg(role) into v_roles from public.member_roles where member_id = v_member;
  v_after := private.role_category(v_roles);
  if tg_table_name = 'clinic_members' then
    v_before := null;
  elsif tg_op = 'INSERT' then
    v_before := private.role_category(array_remove(v_roles, new.role));
  else
    v_before := private.role_category(coalesce(v_roles, '{}') || old.role);
  end if;

  if v_after is null or v_after is not distinct from v_before then
    return null;
  end if;

  select * into v_lim from private.clinic_limits(v_clinic);
  if v_after = 'hekim' and v_lim.doctor_limit is not null and v_lim.doctors_used > v_lim.doctor_limit then
    raise exception 'Paketinizdeki hekim hakkı dolu (% / %). Yükseltme isteyebilirsiniz.',
      v_lim.doctor_limit, v_lim.doctor_limit using errcode = '23514';
  end if;
  if v_after = 'personel' and v_lim.staff_limit is not null and v_lim.staff_used > v_lim.staff_limit then
    raise exception 'Paketinizdeki personel hakkı dolu (% / %). Yükseltme isteyebilirsiniz.',
      v_lim.staff_limit, v_lim.staff_limit using errcode = '23514';
  end if;
  return null;
end;
$$;
