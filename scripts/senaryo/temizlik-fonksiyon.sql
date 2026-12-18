-- Sunucu fonksiyonu testlerinin oluşturduğu verileri siler: "ZZ Senaryo Klinik" klinikleri,
-- "zz-senaryo…@demo.test" hesapları ve "ZZ Senaryo tablet" eşleştirmesi.
begin;
set local session_replication_role = replica;

create temp table zz_c on commit drop as
  select id from public.clinics where name like 'ZZ Senaryo Klinik%';
create temp table zz_u on commit drop as
  select id from auth.users where email like 'zz-senaryo%@demo.test'
  union
  select m.user_id from public.clinic_members m where m.display_name = 'ZZ Senaryo tablet';
create temp table zz_m on commit drop as
  select id from public.clinic_members where user_id in (select id from zz_u);

do $$
declare r record;
begin
  -- ZZ kliniklerinin tüm kayıtları
  for r in select c.table_schema s, c.table_name t from information_schema.columns c
             join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
            where c.table_schema in ('public', 'private') and c.column_name = 'clinic_id' and x.table_type = 'BASE TABLE'
  loop
    execute format('delete from %I.%I where clinic_id in (select id from zz_c)', r.s, r.t);
  end loop;
  -- Test hesaplarının başka kliniklerdeki üyelikleri ve bağlı kayıtları
  for r in select c.table_schema s, c.table_name t from information_schema.columns c
             join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
            where c.table_schema = 'public' and c.column_name = 'member_id' and x.table_type = 'BASE TABLE'
  loop
    execute format('delete from %I.%I where member_id in (select id from zz_m)', r.s, r.t);
  end loop;
end $$;

delete from public.audit_log where actor_user_id in (select id from zz_u) or record_id in (select id from zz_m);
delete from public.clinic_members where id in (select id from zz_m);
delete from public.clinics where id in (select id from zz_c);
delete from private.device_pairings where name = 'ZZ Senaryo tablet';

-- Hesaplar (kimlik ve oturum kayıtları zincirleme silinsin diye tetikleyiciler açık)
set local session_replication_role = origin;
delete from auth.users where id in (select id from zz_u);

-- Testin değiştirdiği ayarlar demo durumuna döner
update public.clinic_subscriptions set doctor_seats = 3 where clinic_id = 'c0000000-0000-4000-8000-000000000001';
update public.clinic_subscriptions set status = 'deneme' where clinic_id = 'c0000000-0000-4000-8000-000000000002';
commit;
