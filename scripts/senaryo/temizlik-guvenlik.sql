-- Güvenlik testlerinin yüklediği dosyaların kayıtlarını siler (adında "zz-senaryo" geçenler)
-- ve testin değiştirdiği abonelik durumunu demo hâline döndürür.
begin;
set local session_replication_role = replica;
delete from storage.objects where name like '%zz-senaryo%';
update public.clinic_subscriptions set status = 'aktif' where clinic_id = 'c0000000-0000-4000-8000-000000000001';
commit;
