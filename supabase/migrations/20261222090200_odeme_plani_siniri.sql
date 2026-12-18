-- =============================================================================
-- Ödeme planı, hastanın ödeyeceği tutarı aşamaz.
--
-- Taksit toplamı denetlenmiyordu; 5.000 TL borcu olan hastaya 999.000 TL'lik plan
-- açılabiliyordu (senaryo testleriyle bulundu). Yanlış yazılan bir tutar, hastaya gecikmiş
-- taksit uyarıları ve hatalı tahsilat takibi demekti.
--
-- Üst sınır = kalan borç + henüz yapılmamış (borca yazılmamış) tedavilerin ücreti
--             − hastanın diğer ödeme planlarındaki ödenmemiş taksitler.
-- Tedavi bitmeden yapılan taksit anlaşmaları bu yüzden yine yapılabilir.
-- =============================================================================

create function private.tl_text(p_kurus bigint)
returns text
language sql immutable set search_path = ''
as $$
  select translate(to_char(p_kurus / 100.0, 'FM999,999,999,990.00'), ',.', '.,') || ' TL'
$$;

create or replace function public.create_payment_plan(p_patient uuid, p_title text, p_note text, p_installments jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_clinic uuid;
  v_id     uuid;
  v_total  integer;
  v_n      integer;
  v_debt   bigint;
  v_planned bigint;
  v_other  bigint;
  v_limit  bigint;
begin
  select clinic_id into v_clinic from public.patients where id = p_patient;
  if v_clinic is null then
    raise exception 'Hasta bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_clinic, 'odeme.yaz') then
    raise exception 'Ödeme planı oluşturma yetkiniz yok.' using errcode = '42501';
  end if;
  v_n := jsonb_array_length(coalesce(p_installments, '[]'));
  if v_n < 1 or v_n > 60 then
    raise exception 'Taksit sayısı 1 ile 60 arasında olmalı.' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(p_installments) e
              where (e ->> 'amount') is null or (e ->> 'amount')::integer <= 0
                 or (e ->> 'due_date') is null) then
    raise exception 'Her taksitin tarihi ve sıfırdan büyük tutarı olmalı.' using errcode = '23514';
  end if;
  select sum((e ->> 'amount')::integer) into v_total from jsonb_array_elements(p_installments) e;

  -- Taksitler hastanın ödeyeceği tutarı aşamaz: kalan borç + henüz yapılmamış (borca
  -- yazılmamış) tedavilerin ücreti − diğer ödeme planlarının ödenmemiş taksitleri.
  select b.total_charged - b.total_paid into v_debt
    from public.patient_balances b where b.patient_id = p_patient;
  select coalesce(sum(t.amount), 0) into v_planned
    from public.treatments t
   where t.patient_id = p_patient and t.status <> 'tamamlandi' and t.amount is not null
     and not exists (select 1 from public.patient_charges c
                      where c.treatment_id = t.id and c.cancelled_at is null);
  select coalesce(sum(greatest(i.amount - i.paid, 0)), 0) into v_other
    from public.installment_status i where i.patient_id = p_patient;
  v_limit := greatest(coalesce(v_debt, 0), 0) + v_planned - v_other;
  if v_total > v_limit then
    raise exception 'Taksitlerin toplamı (%) hastanın ödeyeceği tutarı (%) aşıyor. Ödenecek tutar: kalan borç + henüz yapılmamış tedaviler − diğer ödeme planlarının kalan taksitleri.',
      private.tl_text(v_total), private.tl_text(greatest(v_limit, 0)) using errcode = '23514';
  end if;

  insert into public.payment_plans (clinic_id, patient_id, title, total, note, created_by_name)
  values (v_clinic, p_patient, coalesce(nullif(trim(p_title), ''), 'Ödeme planı'), v_total,
          nullif(trim(coalesce(p_note, '')), ''), private.member_name(v_clinic))
  returning id into v_id;

  insert into public.payment_installments (clinic_id, plan_id, seq, due_date, amount)
  select v_clinic, v_id, e.ord, (e.value ->> 'due_date')::date, (e.value ->> 'amount')::integer
    from jsonb_array_elements(p_installments) with ordinality as e(value, ord)
   order by (e.value ->> 'due_date')::date, e.ord;
  -- Sıra numarası vade sırasına göre
  update public.payment_installments i set seq = s.rn
    from (select id, row_number() over (order by due_date, seq) + 1000 as rn
            from public.payment_installments where plan_id = v_id) s
   where i.id = s.id;
  update public.payment_installments set seq = seq - 1000 where plan_id = v_id;
  return v_id;
end;
$function$;
