// =============================================================================
// Yönetici paneli — yeni klinik açma (sunucu tarafı)
//
// Yalnızca platform yöneticisi çağırabilir (oturumundaki JWT ile is_platform_admin denetlenir).
//   1) Sahibin e-postasıyla hesap yoksa şifresiz bir hesap açar (kayıt olma kapalı kalır),
//   2) platform_create_clinic ile kliniği, sahibi ve koltukları oluşturur,
//   3) sahibe "şifre belirleme" kodunu e-postayla gönderir; sahip uygulamadaki
//      "Şifremi unuttum" ekranında kodu girip şifresini belirler.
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Body = {
  clinicName?: string;
  ownerName?: string;
  ownerEmail?: string;
  ownerIsDoctor?: boolean;
  chairs?: number;
  plan?: string;
  trialDays?: number;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Yalnızca POST.' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const authHeader = req.headers.get('Authorization') ?? '';

  // Çağıran platform yöneticisi mi? (kendi oturumuyla)
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: isAdmin, error: adminError } = await caller.rpc('is_platform_admin');
  if (adminError || !isAdmin) return json({ error: 'Bu işlem yalnızca platform yöneticisi içindir.' }, 403);

  const b = (await req.json().catch(() => ({}))) as Body;
  const clinicName = (b.clinicName ?? '').trim();
  const ownerName = (b.ownerName ?? '').trim();
  const ownerEmail = (b.ownerEmail ?? '').trim().toLowerCase();
  const chairs = Number(b.chairs ?? 1);
  const plan = (b.plan ?? 'baslangic').trim();
  const trialDays = Number(b.trialDays ?? 14);
  if (clinicName.length < 2 || clinicName.length > 120) return json({ error: 'Klinik adını yazın.' }, 400);
  if (ownerName.length < 2 || ownerName.length > 80) return json({ error: 'Sahibin adını yazın.' }, 400);
  if (!EMAIL_RE.test(ownerEmail)) return json({ error: 'Geçerli bir e-posta adresi girin.' }, 400);
  if (!Number.isInteger(chairs) || chairs < 1 || chairs > 20) {
    return json({ error: 'Koltuk sayısı 1 ile 20 arasında olmalı.' }, 400);
  }
  if (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 60) {
    return json({ error: 'Deneme süresi 0 ile 60 gün arasında olmalı.' }, 400);
  }

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Hesap varsa onu kullan, yoksa şifresiz aç
  const { data: existing, error: lookupError } = await admin.rpc('platform_user_id_by_email', {
    p_email: ownerEmail,
  });
  if (lookupError) return json({ error: 'Sunucu hatası. Tekrar deneyin.' }, 500);
  let userId = existing as string | null;
  let created = false;
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({ email: ownerEmail, email_confirm: true });
    if (error || !data.user) return json({ error: 'Sahibin hesabı açılamadı.' }, 500);
    userId = data.user.id;
    created = true;
  }

  const { data: clinicId, error: createError } = await admin.rpc('platform_create_clinic', {
    p_name: clinicName,
    p_owner_user: userId,
    p_owner_name: ownerName,
    p_owner_is_doctor: !!b.ownerIsDoctor,
    p_chairs: chairs,
    p_plan: plan,
    p_trial_days: trialDays,
  });
  if (createError) {
    if (created) await admin.auth.admin.deleteUser(userId);
    return json({ error: createError.message || 'Klinik açılamadı.' }, 400);
  }

  // Şifre belirleme kodu (Şifremi unuttum e-postası). Gönderilemezse klinik yine açıktır.
  let mailSent = true;
  if (created) {
    const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: mailError } = await anon.auth.resetPasswordForEmail(ownerEmail);
    mailSent = !mailError;
  }

  return json({ clinicId, newAccount: created, mailSent });
});
