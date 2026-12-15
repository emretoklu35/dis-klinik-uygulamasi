-- =============================================================================
-- Proforma seçenekleri
--   * Fiyat listesi kalemlerine İngilizce ad (proforma İngilizce hazırlanırken kullanılır).
--   * Klinik varsayılanı: belge dili, türü, görünen bölümler ve not metni.
--     Yalnızca yönetim (sahip / yönetici) kaydeder; herkes okur.
-- =============================================================================

alter table public.price_list_items add column name_en text
  check (name_en is null or length(trim(name_en)) > 0);
grant update (name_en) on public.price_list_items to authenticated;

alter table public.clinics add column proforma_options jsonb not null default '{}'::jsonb;

-- Proformayı görebilen herkes (hekim dahil) çeviri adlarına ulaşabilsin: fiyatlar gizli kalır.
create function public.procedure_translations(p_clinic uuid)
returns table (id uuid, name text, name_en text)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.name, i.name_en
    from public.price_list_items i
   where i.clinic_id = p_clinic
     and i.name_en is not null
     and private.current_member(p_clinic) is not null
$$;

create function public.set_proforma_options(p_clinic uuid, p_options jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if private.task_level(private.current_member(p_clinic)) <> 1 then
    raise exception 'Proforma varsayılanlarını yalnızca yönetim değiştirir.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_options) <> 'object' or length(p_options::text) > 8000 then
    raise exception 'Geçersiz proforma seçenekleri.' using errcode = '22023';
  end if;
  update public.clinics set proforma_options = p_options where id = p_clinic;
end;
$$;

revoke execute on function public.procedure_translations(uuid) from public, anon;
grant execute on function public.procedure_translations(uuid) to authenticated;
revoke execute on function public.set_proforma_options(uuid, jsonb) from public, anon;
grant execute on function public.set_proforma_options(uuid, jsonb) to authenticated;
