-- =============================================================================
-- İzin temizliği (buluta geçiş öncesi güvenlik testleriyle bulundu).
--
-- Supabase'in varsayılan ayrıcalıkları yüzünden anonim (giriş yapmamış) ve giriş yapmış
-- rollere tüm tablolarda TRUNCATE / TRIGGER / REFERENCES izni verilmişti. API bu komutları
-- çalıştırmadığı için açık bir kapı değildi; yine de hiçbir rolün ihtiyacı yok (TRUNCATE
-- satır güvenliğini atlar). Hem mevcut tablolardan hem yeni tablolar için varsayılandan
-- kaldırılır. Anonim rolün dizilerdeki (sequence) izni de kaldırılır.
--
-- Ayrıca bu sürümde eklenen iki iç fonksiyonun varsayılan (herkese açık) çalıştırma izni
-- kapatılır; ikisi de yalnızca tetikleyici / security definer fonksiyon içinden çalışır.
-- =============================================================================

revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon;

alter default privileges for role postgres in schema public
  revoke truncate, trigger, references on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon;

revoke execute on function private.tl_text(bigint) from public, anon;
revoke execute on function private.payments_respect_cash_closing() from public, anon;
