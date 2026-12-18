// =============================================================================
// Yönetici paneli — kliniği tüm verisiyle silme (sunucu tarafı)
//
// Yalnızca platform yöneticisi çağırabilir. Yanlışlıkla silmeye karşı kliniğin adı
// aynen yazılmalıdır. Sırasıyla:
//   1) kliniğin depodaki dosyalarını listeler (röntgen, belge, profil fotoğrafı),
//   2) platform_delete_clinic ile tüm kayıtları siler (geri alınamaz),
//   3) dosyaları depodan siler,
//   4) yalnızca bu klinikte üyeliği olan hesapları kapatır.
// Sunucu anahtarı (service role) yalnızca burada kullanılır; uygulamaya gitmez.
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Yalnızca POST.' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: isAdmin, error: adminError } = await caller.rpc('is_platform_admin');
  if (adminError || !isAdmin) return json({ error: 'Bu işlem yalnızca platform yöneticisi içindir.' }, 403);

  const b = (await req.json().catch(() => ({}))) as { clinicId?: string; confirmName?: string };
  const clinicId = (b.clinicId ?? '').trim();
  if (!UUID_RE.test(clinicId)) return json({ error: 'Klinik bulunamadı.' }, 400);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: files, error: filesError } = await admin.rpc('platform_clinic_files', { p_clinic: clinicId });
  if (filesError) return json({ error: 'Sunucu hatası. Tekrar deneyin.' }, 500);

  // Klinik adı (onay) veritabanında denetlenir; eşleşmezse hiçbir şey silinmez
  const { data: users, error: deleteError } = await admin.rpc('platform_delete_clinic', {
    p_clinic: clinicId,
    p_confirm_name: b.confirmName ?? '',
  });
  if (deleteError) return json({ error: deleteError.message || 'Klinik silinemedi.' }, 400);

  // Dosyalar (kayıtlar silindi; dosya silinemezse yalnızca depoda yer kaplar)
  let fileErrors = 0;
  const byBucket = new Map<string, string[]>();
  for (const f of (files ?? []) as { bucket: string; path: string }[]) {
    byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.path]);
  }
  for (const [bucket, paths] of byBucket) {
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { error } = await admin.storage.from(bucket).remove(chunk);
      if (error) fileErrors += chunk.length;
    }
  }

  // Yalnızca bu klinikte olan hesaplar
  let accounts = 0;
  for (const id of (users ?? []) as string[]) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (!error) accounts += 1;
  }

  return json({ deleted: true, files: (files ?? []).length, fileErrors, accounts });
});
