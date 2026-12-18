-- =============================================================================
-- Düzeltme: ödeme ve borç kayıtları kimse için okunamıyor / yazılamıyordu.
--
-- patient_payments ve patient_charges kuralları private.finance_access'i çağırır. Kurallar
-- oturumdaki kullanıcının yetkisiyle çalıştığı için fonksiyonu çalıştırma izni gerekir.
-- 20261212090000_tedavi_onami'ndaki "revoke execute on all functions in schema private
-- from public" satırı, yalnızca varsayılan (public) izne dayanan bu fonksiyonun iznini de
-- düşürdü; uygulamada "permission denied for function finance_access" hatası çıkıyordu.
-- Çok rollü senaryo testleriyle bulundu.
-- =============================================================================

grant execute on function private.finance_access(uuid, uuid, text) to authenticated;
