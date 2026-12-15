-- =============================================================================
-- Anlık bildirim: notifications tablosundaki değişiklikler Realtime ile yayınlanır.
-- Kişi yalnızca kendi satırlarını alır (mevcut "kendi bildirimlerim" RLS kuralı geçerlidir);
-- zil rozeti, Bildirimler ve gelen kutusu sayfa yenilenmeden güncellenir.
-- =============================================================================

alter publication supabase_realtime add table public.notifications;
