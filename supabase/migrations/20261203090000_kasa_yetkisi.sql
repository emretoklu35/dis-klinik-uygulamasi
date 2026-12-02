-- Kasa: kliniğin toplam tahsilatı, kasa kapanışı ve taksit takibi yalnızca
-- sahip, yönetici, resepsiyon ve muhasebeye açık (kasa.oku).
-- Hekim, hastanın sayfasında o hastanın borç ve ödemelerini görmeye devam eder (odeme.oku).
insert into public.role_permissions (role, permission) values
  ('sahip', 'kasa.oku'), ('yonetici', 'kasa.oku'), ('resepsiyonist', 'kasa.oku'), ('muhasebe', 'kasa.oku')
on conflict do nothing;

drop policy "kasa kapanisi okuma" on public.cash_closings;
create policy "kasa kapanisi okuma" on public.cash_closings for select to authenticated
  using (clinic_id in (select private.clinics_with('kasa.oku')));
