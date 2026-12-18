-- =============================================================================
-- Büyük klinik listeleri (yük testiyle bulundu).
--
-- Hastalar ekranı, son / sıradaki ziyaret tarihini bulmak için kliniğin TÜM randevularını
-- (yük testinde 21.000) indirip telefonda eşleştiriyordu; API'nin 1.000 satır sınırına
-- takılınca da tarihler yanlış çıkıyordu. Borçlu hastalar listesi de tüm hastaların
-- bakiyesini indiriyordu. Artık sunucu hasta başına tek satır özet döndürür.
-- İkisi de çağıranın yetkisiyle çalışır (security invoker): satır kuralları aynen geçerli.
-- =============================================================================

create function public.patient_visit_dates(p_clinic uuid)
returns table (patient_id uuid, next_at timestamptz, last_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select a.patient_id,
         min(a.starts_at) filter (where a.status in ('bekliyor', 'onaylandi') and a.starts_at >= now()),
         max(a.starts_at) filter (where a.status = 'tamamlandi' and a.starts_at < now())
    from public.appointments a
   where a.clinic_id = p_clinic and a.patient_id is not null
   group by a.patient_id
  having count(*) filter (where (a.status in ('bekliyor', 'onaylandi') and a.starts_at >= now())
                             or (a.status = 'tamamlandi' and a.starts_at < now())) > 0
   order by a.patient_id
$$;
revoke execute on function public.patient_visit_dates(uuid) from public, anon;
grant execute on function public.patient_visit_dates(uuid) to authenticated;

create function public.patient_debts(p_clinic uuid)
returns table (patient_id uuid, remaining bigint)
language sql stable security invoker set search_path = ''
as $$
  select b.patient_id, (b.total_charged - b.total_paid)::bigint
    from public.patient_balances b
   where b.clinic_id = p_clinic and b.total_charged > b.total_paid
   order by b.patient_id
$$;
revoke execute on function public.patient_debts(uuid) from public, anon;
grant execute on function public.patient_debts(uuid) to authenticated;
