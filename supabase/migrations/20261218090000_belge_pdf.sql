-- =============================================================================
-- Hasta belgelerine PDF: taranmış (tarayıcı / e-posta ile gelen) belgeler PDF olarak da
-- yüklenebilir. Bir belge fotoğraf sayfaları ve PDF dosyalarından oluşabilir (en çok 10).
-- Yetki, yol ve değiştirilemezlik kuralları aynı kalır.
-- =============================================================================

update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf']
 where id = 'belgeler';
