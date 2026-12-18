-- =============================================================================
-- Kapanan günün kasası kilitlenir.
--
-- Kasa kapatıldıktan sonra o güne nakit ödeme girilebiliyor, nakit ödeme iptal edilebiliyor
-- ya da tarihi/yöntemi değiştirilebiliyordu; kapanıştaki "sistemdeki nakit" artık tutmuyordu
-- (senaryo testleriyle bulundu).
--
-- Artık kapanan günün nakit kayıtları değişmez. Değişiklik gerekiyorsa sahip ya da yönetici
-- kasayı gerekçesini yazarak yeniden açar (kasa.ac); açılış kim/ne zaman/neden olarak saklanır,
-- düzeltmeden sonra kasa yeniden sayılıp kapatılır. Kart, havale ve fatura işareti etkilenmez.
-- =============================================================================

insert into public.role_permissions (role, permission)
values ('sahip', 'kasa.ac'), ('yonetici', 'kasa.ac')
on conflict do nothing;

alter table public.cash_closings
  add column reopened_at      timestamptz,
  add column reopened_by      uuid references auth.users (id),
  add column reopened_by_name text,
  add column reopen_reason    text;

-- Bir gün birden çok kez kapatılabilir (araya yeniden açılış girerse); geçerli olan tek
alter table public.cash_closings drop constraint cash_closings_clinic_id_day_key;
create unique index cash_closings_one_open on public.cash_closings (clinic_id, day)
  where reopened_at is null;

create function public.reopen_cash_day(p_clinic uuid, p_day date, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_permission(p_clinic, 'kasa.ac') then
    raise exception 'Kasayı yeniden açma yetkiniz yok.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Kasayı neden yeniden açtığınızı yazın.' using errcode = '23514';
  end if;
  update public.cash_closings
     set reopened_at = now(), reopened_by = auth.uid(),
         reopened_by_name = private.member_name(p_clinic), reopen_reason = trim(p_reason)
   where clinic_id = p_clinic and day = p_day and reopened_at is null;
  if not found then
    raise exception 'Bu günün kasası kapalı değil.' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.reopen_cash_day(uuid, date, text) from public, anon;
grant execute on function public.reopen_cash_day(uuid, date, text) to authenticated;

create function private.payments_respect_cash_closing()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_day date;
begin
  if tg_op = 'UPDATE'
     and new.amount is not distinct from old.amount
     and new.method is not distinct from old.method
     and new.paid_on is not distinct from old.paid_on
     and new.cancelled_at is not distinct from old.cancelled_at
     and new.clinic_id is not distinct from old.clinic_id then
    return new; -- nakit tutarını etkilemeyen değişiklik (ör. fatura işareti)
  end if;

  select c.day into v_day
    from public.cash_closings c
   where c.reopened_at is null
     and ((tg_op <> 'DELETE' and new.method = 'nakit' and c.clinic_id = new.clinic_id and c.day = new.paid_on)
       or (tg_op <> 'INSERT' and old.method = 'nakit' and c.clinic_id = old.clinic_id and c.day = old.paid_on))
   limit 1;
  if v_day is not null then
    raise exception '% günü kasası kapatıldı; o güne ait nakit ödeme eklenemez ya da değiştirilemez. Sahip ya da yönetici Kasa ekranından kasayı yeniden açabilir.',
      to_char(v_day, 'DD.MM.YYYY') using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger patient_payments_cash_closing
  before insert or update or delete on public.patient_payments
  for each row execute function private.payments_respect_cash_closing();
