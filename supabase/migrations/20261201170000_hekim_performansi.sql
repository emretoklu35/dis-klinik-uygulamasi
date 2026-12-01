-- Hekim performansı: dönem içinde her hekim için tek satır özet.
-- Sahip/yönetici (rapor.oku) tüm hekimleri, hekim (rapor.kendi) yalnızca kendini görür.
--
--   visits          seansı biten randevu (tamamlandı ya da uğurlandı)
--   patients        bu seanslardaki farklı hasta
--   new_patients    klinikteki ilk seansı bu dönemde bu hekimle olan hasta
--   booked          dönemdeki randevular (iptal hariç)
--   no_show         gelmedi
--   cancelled       iptal
--   avg_wait_min    bekleme salonundan koltuğa geçiş ortalaması (dakika)
--   chair_minutes   seansı biten randevuların planlanan süresi toplamı
--   done_count      tamamlanan tedavi kalemi
--   done_amount     tamamlanan tedavinin ücreti
--   collected       dönemde alınan ödemelerin hekim payı (prim raporundaki nakit yöntemiyle aynı)
--   plans_created   dönemde açılan plan
--   plans_accepted  bunlardan imzalanan ya da uygulamaya alınan

create function public.report_doctor_performance(p_clinic uuid, p_from date, p_to date)
returns table (
  doctor_member_id uuid, doctor_name text,
  visits integer, patients integer, new_patients integer,
  booked integer, no_show integer, cancelled integer,
  avg_wait_min integer, chair_minutes integer,
  done_count integer, done_amount bigint, collected bigint,
  plans_created integer, plans_accepted integer
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_only uuid := private.report_scope(p_clinic, true);
  v_tz   text;
begin
  select timezone into v_tz from public.clinics where id = p_clinic;

  return query
    with appt as (
      select a.*, (a.starts_at at time zone v_tz)::date as d
      from public.appointments a
      where a.clinic_id = p_clinic
        and (a.starts_at at time zone v_tz)::date between p_from and p_to
        and (v_only is null or a.doctor_member_id = v_only)
    ),
    seen as (
      select * from appt where status = 'tamamlandi' or checked_out_at is not null
    ),
    first_visit as (
      -- Hastanın klinikteki ilk seansı (dönemden bağımsız), hangi hekimle olduğu
      select distinct on (a.patient_id) a.patient_id, a.doctor_member_id,
             (a.starts_at at time zone v_tz)::date as d
      from public.appointments a
      where a.clinic_id = p_clinic and a.patient_id is not null
        and (a.status = 'tamamlandi' or a.checked_out_at is not null)
      order by a.patient_id, a.starts_at
    ),
    tr as (
      select t.doctor_member_id, count(*)::integer as n,
             coalesce(sum((select sum(c.amount) from public.patient_charges c
                            where c.treatment_id = t.id and c.cancelled_at is null)), 0)::bigint as amt
      from public.treatments t
      where t.clinic_id = p_clinic and t.status = 'tamamlandi'
        and coalesce((t.completed_at at time zone v_tz)::date, t.performed_on) between p_from and p_to
        and (v_only is null or t.doctor_member_id = v_only)
      group by t.doctor_member_id
    ),
    pay as (
      select y.patient_id, y.amount
      from public.patient_payments y
      where y.clinic_id = p_clinic and y.cancelled_at is null and y.paid_on between p_from and p_to
    ),
    share as (
      select c.patient_id, t.doctor_member_id, sum(c.amount)::numeric as amt
      from public.patient_charges c
      join public.treatments t on t.id = c.treatment_id
      where c.clinic_id = p_clinic and c.cancelled_at is null
      group by c.patient_id, t.doctor_member_id
    ),
    tot as (select s.patient_id, sum(s.amt) as amt from share s group by s.patient_id),
    coll as (
      select s.doctor_member_id,
             sum(round(pay.amount * s.amt / nullif(tot.amt, 0)))::bigint as amt
      from pay
      join share s on s.patient_id = pay.patient_id
      join tot on tot.patient_id = pay.patient_id
      where v_only is null or s.doctor_member_id = v_only
      group by s.doctor_member_id
    ),
    plans as (
      select p.doctor_member_id, count(*)::integer as created,
             count(*) filter (
               where p.is_active or p.locked_at is not null
                  or exists (select 1 from public.treatment_plan_approvals x where x.plan_id = p.id)
             )::integer as accepted
      from public.treatment_plans p
      where p.clinic_id = p_clinic
        and (p.created_at at time zone v_tz)::date between p_from and p_to
        and (v_only is null or p.doctor_member_id = v_only)
      group by p.doctor_member_id
    ),
    doctors as (
      -- Hekim rolündeki aktif üyeler + dönemde verisi olan herkes
      select m.id from public.clinic_members m
      where m.clinic_id = p_clinic and m.status = 'aktif'
        and exists (select 1 from public.member_roles r where r.member_id = m.id and r.role = 'hekim')
        and (v_only is null or m.id = v_only)
      union select doctor_member_id from appt
      union select doctor_member_id from tr
      union select doctor_member_id from coll
      union select doctor_member_id from plans
    )
    select m.id, m.display_name,
           (select count(*) from seen s where s.doctor_member_id = m.id)::integer,
           (select count(distinct s.patient_id) from seen s where s.doctor_member_id = m.id)::integer,
           (select count(*) from first_visit f
             where f.doctor_member_id = m.id and f.d between p_from and p_to)::integer,
           (select count(*) from appt a where a.doctor_member_id = m.id and a.status <> 'iptal')::integer,
           (select count(*) from appt a where a.doctor_member_id = m.id and a.status = 'gelmedi')::integer,
           (select count(*) from appt a where a.doctor_member_id = m.id and a.status = 'iptal')::integer,
           (select round(avg(extract(epoch from (a.seated_at - a.arrived_at)) / 60))
              from appt a where a.doctor_member_id = m.id
               and a.arrived_at is not null and a.seated_at >= a.arrived_at)::integer,
           coalesce((select sum(extract(epoch from (s.ends_at - s.starts_at)) / 60)
              from seen s where s.doctor_member_id = m.id), 0)::integer,
           coalesce(tr.n, 0), coalesce(tr.amt, 0), coalesce(coll.amt, 0),
           coalesce(plans.created, 0), coalesce(plans.accepted, 0)
    from doctors d
    join public.clinic_members m on m.id = d.id
    left join tr on tr.doctor_member_id = m.id
    left join coll on coll.doctor_member_id = m.id
    left join plans on plans.doctor_member_id = m.id
    order by coalesce(tr.amt, 0) desc, m.display_name;
end;
$$;

revoke execute on function public.report_doctor_performance(uuid, date, date) from public, anon;
grant execute on function public.report_doctor_performance(uuid, date, date) to authenticated;
