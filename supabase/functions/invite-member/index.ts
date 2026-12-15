// =============================================================================
// Ayarlar › Ekip — kişi davet et (sunucu tarafı)
//
//   1) invite_precheck: çağıran kişi ekleyebilir mi, rol verebilir mi, paket sınırı dolu mu?
//      (çağıranın oturumuyla; yetki ve sınır veritabanında denetlenir)
//   2) E-postayla hesap yoksa şifresiz açar (kayıt olma kapalı kalır),
//   3) add_member yine çağıranın oturumuyla: üyelik + roller tek işlemde,
//   4) yeni hesaba şifre belirleme kodu gider (Şifremi unuttum › Kodum var).
// Sunucu anahtarı yalnızca hesap aramak/açmak için kullanılır; uygulamaya gitmez.
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ['hekim', 'yonetici', 'resepsiyonist', 'asistan', 'muhasebe'];

type Body = { clinicId?: string; name?: string; email?: string; roles?: string[] };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Yalnızca POST.' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const b = (await req.json().catch(() => ({}))) as Body;
  const clinicId = (b.clinicId ?? '').trim();
  const name = (b.name ?? '').trim();
  const email = (b.email ?? '').trim().toLowerCase();
  const roles = Array.isArray(b.roles) ? [...new Set(b.roles)] : [];
  if (!clinicId) return json({ error: 'Klinik bulunamadı.' }, 400);
  if (name.length < 2 || name.length > 80) return json({ error: 'Ad soyad yazın.' }, 400);
  if (!EMAIL_RE.test(email)) return json({ error: 'Geçerli bir e-posta adresi girin.' }, 400);
  if (roles.length === 0 || roles.some((r) => !ROLES.includes(r))) {
    return json({ error: 'En az bir rol seçin.' }, 400);
  }

  // Yetki ve paket sınırı — hesap açmadan önce
  const { error: checkError } = await caller.rpc('invite_precheck', { p_clinic: clinicId, p_roles: roles });
  if (checkError) return json({ error: checkError.message || 'Kişi eklenemedi.' }, 400);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: existing, error: lookupError } = await admin.rpc('platform_user_id_by_email', {
    p_email: email,
  });
  if (lookupError) return json({ error: 'Sunucu hatası. Tekrar deneyin.' }, 500);
  let userId = existing as string | null;
  let created = false;
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error || !data.user) return json({ error: 'Hesap açılamadı.' }, 500);
    userId = data.user.id;
    created = true;
  }

  const { data: memberId, error: addError } = await caller.rpc('add_member', {
    p_clinic: clinicId,
    p_user: userId,
    p_name: name,
    p_roles: roles,
  });
  if (addError) {
    if (created) await admin.auth.admin.deleteUser(userId);
    return json({ error: addError.message || 'Kişi eklenemedi.' }, 400);
  }

  let mailSent = true;
  if (created) {
    const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: mailError } = await anon.auth.resetPasswordForEmail(email);
    mailSent = !mailError;
  }

  return json({ memberId, newAccount: created, mailSent });
});
