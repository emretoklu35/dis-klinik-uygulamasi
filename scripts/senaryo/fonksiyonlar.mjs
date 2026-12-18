/**
 * Dentumi — sunucu fonksiyonları testleri (yerel Supabase + `supabase functions serve`).
 *
 * admin-create-clinic (yönetici paneli klinik açar), invite-member (Ekip › Kişi davet et),
 * pair-device (mesai tableti eşleştirme): yetkisiz çağrı, geçersiz girdi, paket sınırı,
 * yarım kalan işlemde hesabın geri silinmesi, Mailpit'e düşen şifre kodu e-postası.
 *
 * Test verisi "zz-senaryo" ile başlayan e-postalara ve "ZZ Senaryo" adlı klinik/tablete
 * bağlıdır; temizlik-fonksiyon.sql başta ve sonda çalışır.
 */
import {
  C1,
  C2,
  MAILPIT,
  URL,
  KEY,
  anonClient,
  check,
  finish,
  login,
  loginAll,
  section,
  sql,
  sqlFile,
  step,
} from './ortak.mjs';

const cleanup = () => {
  sqlFile('temizlik-fonksiyon.sql');
};
cleanup();
const U = await loginAll();

/** Fonksiyonu uygulamadaki gibi çağırır; 2xx dışı yanıt hata sayılır */
async function call(name, body, client) {
  const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
  const res = await fetch(`${URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { data } : { error: { message: `${res.status}: ${data.error ?? '?'}` } };
}
const userCount = (email) => sql(`select count(*) from auth.users where email = '${email}'`);

async function mailTo(email) {
  // Mailpit gönderimi birkaç yüz ms sürebilir
  for (let i = 0; i < 20; i++) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const j = await r.json();
    if (j.messages?.length) return j.messages;
    await new Promise((ok) => setTimeout(ok, 250));
  }
  return [];
}

// ---------------------------------------------------------------------------
section('1 · Yönetici paneli: klinik açma (admin-create-clinic)');
const OWNER = 'zz-senaryo-sahip@demo.test';
const clinicBody = (over = {}) => ({
  clinicName: 'ZZ Senaryo Klinik',
  ownerName: 'ZZ Senaryo Sahip',
  ownerEmail: OWNER,
  ownerIsDoctor: true,
  chairs: 2,
  plan: 'baslangic',
  trialDays: 14,
  ...over,
});
await step(
  'Giriş yapmamış biri klinik açamaz',
  () => call('admin-create-clinic', clinicBody()),
  'err',
);
await step(
  'Klinik sahibi (platform yöneticisi değil) klinik açamaz',
  () => call('admin-create-clinic', clinicBody(), U.sahip),
  'err',
);
await step(
  'Geçersiz e-posta reddedilir',
  () => call('admin-create-clinic', clinicBody({ ownerEmail: 'zz-senaryo@' }), U.platform),
  'err',
);
await step(
  'Deneme süresi 60 günü geçemez',
  () => call('admin-create-clinic', clinicBody({ trialDays: 90 }), U.platform),
  'err',
);
await step(
  'Koltuk sayısı 1–20 dışında olamaz',
  () => call('admin-create-clinic', clinicBody({ chairs: 0 }), U.platform),
  'err',
);
await step(
  'Olmayan paket reddedilir',
  () => call('admin-create-clinic', clinicBody({ plan: 'zz-yok' }), U.platform),
  'err',
);
await check('Reddedilen istek arkada hesap bırakmaz', () =>
  userCount(OWNER) === '0' ? true : 'yetim hesap kaldı',
);
const made = await step('Platform yöneticisi yeni klinik açar', () =>
  call('admin-create-clinic', clinicBody(), U.platform),
);
const NEW_CLINIC = made.data?.clinicId;
await check('Yeni hesap açıldı ve şifre kodu e-postası gönderildi', () =>
  made.data?.newAccount && made.data?.mailSent ? true : JSON.stringify(made.data),
);
const ownerMails = await mailTo(OWNER);
await check('Mailpit: sahibe 1 e-posta', () =>
  ownerMails.length === 1 ? true : `${ownerMails.length} e-posta`,
);
await check('Klinik 14 günlük Başlangıç denemesiyle, 2 koltukla açıldı', () => {
  const v = sql(
    `select s.status || '|' || s.plan_code || '|' || (s.trial_ends_at::date - current_date) || '|' || (select count(*) from chairs where clinic_id = c.id)
       from clinics c join clinic_subscriptions s on s.clinic_id = c.id
      where c.id = '${NEW_CLINIC}'`,
  );
  return v === 'deneme|baslangic|14|2' ? true : v || 'klinik yok';
});
await check('Sahip kliniğe sahip + hekim olarak eklendi', () => {
  const v = sql(
    `select string_agg(r.role::text, ',' order by r.role) from clinic_members m
       join auth.users u on u.id = m.user_id join member_roles r on r.member_id = m.id
      where m.clinic_id = '${NEW_CLINIC}' and u.email = '${OWNER}'`,
  );
  return v === 'sahip,hekim' || v === 'hekim,sahip' ? true : v;
});
await step(
  'Aynı e-postaya ikinci klinik açılamaz (bir hesap tek kliniğe bağlı)',
  () => call('admin-create-clinic', clinicBody({ clinicName: 'ZZ Senaryo Klinik 2' }), U.platform),
  'err',
);
await check('Reddedilen ikinci klinik ne klinik ne hesap bıraktı', () => {
  const v = sql(`select count(*) from clinics where name = 'ZZ Senaryo Klinik 2'`);
  return v === '0' && userCount(OWNER) === '1' ? true : `klinik ${v}, hesap ${userCount(OWNER)}`;
});
await step(
  'Yeni sahip başka kliniğin hastalarını göremez',
  async () => {
    sql(
      `update auth.users set encrypted_password = extensions.crypt('ZzSenaryo-${'9'.repeat(6)}', extensions.gen_salt('bf')) where email = '${OWNER}'`,
    );
    const c = await login(OWNER, `ZzSenaryo-${'9'.repeat(6)}`);
    return c.from('patients').select('id').eq('clinic_id', C1);
  },
  (r) =>
    r.error ? `hata: ${r.error.message}` : r.data.length === 0 ? true : `${r.data.length} hasta`,
);

// ---------------------------------------------------------------------------
section('2 · Ekip: kişi davet etme (invite-member)');
const INV = 'zz-senaryo-davet@demo.test';
const invite = (over = {}) => ({
  clinicId: C1,
  name: 'ZZ Senaryo Asistan',
  email: INV,
  roles: ['asistan'],
  ...over,
});
await step('Giriş yapmamış biri davet edemez', () => call('invite-member', invite()), 'err');
await step(
  'Resepsiyon kişi davet edemez',
  () => call('invite-member', invite(), U.resepsiyon),
  'err',
);
await step(
  'Sahip rolüyle davet edilemez',
  () => call('invite-member', invite({ roles: ['sahip'] }), U.sahip),
  'err',
);
await step(
  'Başka kliniğin sahibi bu kliniğe davet edemez',
  () => call('invite-member', invite(), U.klinik2),
  'err',
);
await step(
  'Başka kliniğe bağlı e-posta davet edilemez',
  () => call('invite-member', invite({ email: 'klinik2@demo.test' }), U.sahip),
  'err',
);
await check('Reddedilen davetler arkada hesap bırakmaz', () =>
  userCount(INV) === '0' ? true : 'yetim hesap kaldı',
);
const inv = await step('Sahip yeni asistanı davet eder', () =>
  call('invite-member', invite(), U.sahip),
);
await check('Yeni hesap açıldı, şifre kodu gönderildi', () =>
  inv.data?.newAccount && inv.data?.mailSent ? true : JSON.stringify(inv.data),
);
const invMails = await mailTo(INV);
await check('Mailpit: davet edilene 1 e-posta', () =>
  invMails.length === 1 ? true : `${invMails.length} e-posta`,
);
await check('Kişi kliniğe asistan rolüyle eklendi', () => {
  const v = sql(
    `select string_agg(r.role::text, ',') from clinic_members m join member_roles r on r.member_id = m.id
      where m.id = '${inv.data?.memberId}' and m.clinic_id = '${C1}'`,
  );
  return v === 'asistan' ? true : v;
});
await step(
  'Aynı kişi ikinci kez davet edilemez',
  () => call('invite-member', invite(), U.sahip),
  'err',
);
await check('İkinci davet ikinci hesap açmadı', () =>
  userCount(INV) === '1' ? true : 'çift hesap',
);

const DOC = 'zz-senaryo-hekim@demo.test';
sql(
  `update clinic_subscriptions set doctor_seats = (select count(distinct m.id) from clinic_members m join member_roles r on r.member_id = m.id where m.clinic_id = '${C1}' and m.status = 'aktif' and r.role = 'hekim') where clinic_id = '${C1}'`,
);
await step(
  'Hekim hakkı doluyken hekim davet edilemez',
  () =>
    call(
      'invite-member',
      invite({ email: DOC, name: 'ZZ Senaryo Hekim', roles: ['hekim'] }),
      U.sahip,
    ),
  'err',
);
await check('Sınıra takılan davet hesap açmadı', () =>
  userCount(DOC) === '0' ? true : 'yetim hesap kaldı',
);
sql(`update clinic_subscriptions set doctor_seats = 3 where clinic_id = '${C1}'`);
sql(`update clinic_subscriptions set status = 'salt_okunur' where clinic_id = '${C2}'`);
await step(
  'Salt okunur klinik kişi davet edemez',
  () =>
    call(
      'invite-member',
      invite({ clinicId: C2, email: 'zz-senaryo-k2@demo.test', name: 'ZZ Senaryo K2' }),
      U.klinik2,
    ),
  'err',
);
sql(`update clinic_subscriptions set status = 'deneme' where clinic_id = '${C2}'`);

// ---------------------------------------------------------------------------
section('3 · Mesai tableti eşleştirme (pair-device)');
await step('Kodsuz istek reddedilir', () => call('pair-device', {}), 'err');
await step('Uydurma kod reddedilir', () => call('pair-device', { code: 'ABCD-EFGH' }), 'err');
await step(
  'Resepsiyon eşleştirme kodu üretemez',
  () => U.resepsiyon.rpc('create_device_pairing', { p_clinic: C1, p_name: 'ZZ Senaryo tablet' }),
  'err',
);
const pair = await step('Yönetici eşleştirme kodu üretir', () =>
  U.yonetici.rpc('create_device_pairing', { p_clinic: C1, p_name: 'ZZ Senaryo tablet' }),
);
const CODE = pair.data?.[0]?.code;
const dev = await step('Tablet kodla eşleşir (küçük harf ve tiresiz yazılsa da)', () =>
  call('pair-device', { code: CODE?.replace('-', '').toLowerCase() }),
);
await step('Aynı kod ikinci kez kullanılamaz', () => call('pair-device', { code: CODE }), 'err');
const tablet = await step('Tablet aldığı bilgiyle giriş yapar', async () => {
  const c = anonClient();
  const { error } = await c.auth.signInWithPassword({
    email: dev.data?.email,
    password: dev.data?.password,
  });
  return error ? { error } : { data: c };
});
await step(
  'Tablet hasta listesini göremez',
  () => tablet.data.from('patients').select('id').limit(5),
  (r) => (r.error ? true : r.data.length === 0 ? true : `${r.data.length} hasta`),
);
await check('Tablet hesabı kliniğe yalnızca mesai ekranı olarak bağlı', () => {
  const v = sql(
    `select string_agg(r.role::text, ',') from clinic_members m join auth.users u on u.id = m.user_id
       join member_roles r on r.member_id = m.id where u.email = '${dev.data?.email}'`,
  );
  return v === 'ekran' ? true : v || 'üyelik yok';
});

// ---------------------------------------------------------------------------
// Mailpit'teki test e-postaları da silinir
const ids = [...ownerMails, ...invMails].map((m) => m.ID);
if (ids.length)
  await fetch(`${MAILPIT}/api/v1/messages`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ IDs: ids }),
  });
finish(cleanup);
