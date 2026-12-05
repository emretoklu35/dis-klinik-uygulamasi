-- =============================================================================
-- Aktivite akışı tüm ekibe açık: herkes klinikte ne yapıldığını görür.
-- Ödeme satırlarında kimin ne kadar ödediği (hasta adı ve tutar) yalnızca tüm
-- ödemeleri görenlere (odeme.tumu: sahip, yönetici, muhasebe, resepsiyon) gösterilir.
-- Not içerikleri yine not okuma kuralına bağlı: yetkisi olmayan "not yazıldı" olayını
-- görür ama metnini görmez; gizli klinik notlar hiç görünmez.
-- =============================================================================

create function public.clinic_activity(p_clinic uuid, p_since timestamptz, p_until timestamptz)
returns setof public.activity_feed
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_money boolean;
begin
  if private.current_member(p_clinic) is null then
    raise exception 'Bu kliniğin aktivite akışını görme yetkiniz yok.' using errcode = '42501';
  end if;
  v_money := private.has_permission(p_clinic, 'odeme.tumu');

  return query
    select f.id, f.clinic_id, f.occurred_at, f.category, f.event,
           case when f.category = 'odeme' and not v_money then null else f.patient_id end,
           case when f.category = 'odeme' and not v_money then null else f.patient_name end,
           f.actor_user_id,
           f.title,
           case
             when f.category <> 'not' then f.detail
             when n.kind = 'odeme' then case when v_money then f.detail end
             when private.can_read_note(f.clinic_id, n.kind, n.hidden) then f.detail
           end,
           case when f.category = 'odeme' and not v_money then null else f.amount end
      from public.activity_feed f
      left join public.patient_notes n on f.category = 'not' and f.id = 'n-' || n.id::text
     where f.clinic_id = p_clinic
       and f.occurred_at >= p_since and f.occurred_at <= p_until
       -- gizli klinik notun varlığı da görünmesin
       and not (f.category = 'not' and coalesce(n.hidden, false)
                and not private.has_permission(p_clinic, 'not.gizli'))
     order by f.occurred_at desc
     limit 400;
end;
$$;
revoke execute on function public.clinic_activity(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.clinic_activity(uuid, timestamptz, timestamptz) to authenticated;
