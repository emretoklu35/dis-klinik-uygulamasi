-- Hekimin takvim rengi (0–7: uygulamadaki 8 renklik paletin sırası).
-- Sahip/yönetim (uye.yonet) Ayarlar › Ekip'teki kişi kartından seçer. Boşsa uygulama,
-- başka hekimlerin kullanmadığı ilk rengi verir.

alter table public.clinic_members
  add column calendar_color smallint check (calendar_color between 0 and 7);

grant update (calendar_color) on public.clinic_members to authenticated;

-- Mevcut aktif hekimlere bugün takvimde gördükleri renk (ada göre sıra) kalıcı yazılır;
-- böylece yeni hekim eklendiğinde kimsenin rengi kaymaz.
with ordered as (
  select cm.id,
         (row_number() over (partition by cm.clinic_id order by cm.display_name collate "tr-TR-x-icu") - 1) % 8 as idx
  from public.clinic_members cm
  join public.member_roles mr on mr.member_id = cm.id and mr.role = 'hekim'
  where cm.status = 'aktif'
)
update public.clinic_members cm
set calendar_color = o.idx
from ordered o
where o.id = cm.id;
