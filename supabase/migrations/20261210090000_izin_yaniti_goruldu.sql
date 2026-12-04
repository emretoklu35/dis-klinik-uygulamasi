-- =============================================================================
-- Onay ve Hatırlatmalar: "İzin talebiniz onaylandı/reddedildi" bilgisi bir kez
-- görülünce düşer. Görüldü bilgisi veritabanında tutulur (telefon ve web aynı).
-- =============================================================================

alter table public.staff_leaves add column seen_at timestamptz;

-- Kişi yalnızca kendi izin kaydının yanıtını "görüldü" işaretleyebilir.
create function public.mark_leaves_seen(p_ids uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.staff_leaves l
     set seen_at = now()
   where l.id = any(p_ids)
     and l.seen_at is null
     and l.status <> 'bekliyor'
     and l.member_id = private.current_member(l.clinic_id);
end;
$$;
revoke execute on function public.mark_leaves_seen(uuid[]) from public, anon;
grant execute on function public.mark_leaves_seen(uuid[]) to authenticated;

-- Yeniden karar verilirse (ör. onay geri alınıp reddedilirse) bilgi yeniden görünsün.
create function private.staff_leave_reset_seen()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.decided_at is distinct from old.decided_at or new.status is distinct from old.status then
    new.seen_at := null;
  end if;
  return new;
end;
$$;
create trigger staff_leaves_reset_seen
  before update of status, decided_at on public.staff_leaves
  for each row execute function private.staff_leave_reset_seen();
