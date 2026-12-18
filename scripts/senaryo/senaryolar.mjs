/**
 * Dentumi — çok rollü senaryo testleri (yerel Supabase).
 *
 * Her rol kendi demo hesabıyla giriş yapar; istekler uygulamadaki gibi RLS kurallarından ve
 * RPC'lerden geçer: hasta kaydından ödemeye, klinikler arası izolasyon, yetki yükseltme
 * denemeleri, izin/randevu çakışması, laboratuvar, paket sınırı (eşzamanlı), salt okunur ve
 * durdurulmuş hesap, kasa.
 *
 * Çalıştırma: npm run db:start, sonra npm run test:senaryo
 * Test verisi "ZZ Senaryo" adlı hastalara bağlıdır; betik başta ve sonda temizlik.sql'i
 * çalıştırır, değiştirdiği ayarları demo durumuna döndürür.
 */
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const env = Object.fromEntries(
  read('.env.local')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const URL = env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
// Yerel demo şifresi seed.sql'den okunur (yalnızca yerel test hesapları)
const PASSWORD = read('supabase/seed.sql').match(/v_password text := '([^']+)'/)[1];
const DB_CONTAINER = `supabase_db_${read('supabase/config.toml').match(/^project_id = "([^"]+)"/m)[1]}`;
const DOCKER = process.env.DOCKER_BIN ?? 'docker';

const C1 = 'c0000000-0000-4000-8000-000000000001';
const M = {
  A: 'b0000000-0000-4000-8000-000000000001', // Dr. Demo A (sahip + hekim)
  B: 'b0000000-0000-4000-8000-000000000002', // Dr. Demo B (hekim)
  yonetici: 'b0000000-0000-4000-8000-000000000003',
  resepsiyon: 'b0000000-0000-4000-8000-000000000004',
  asistan: 'b0000000-0000-4000-8000-000000000005',
  muhasebe: 'b0000000-0000-4000-8000-000000000007',
};
const CH = [
  'd0000000-0000-4000-8000-000000000001',
  'd0000000-0000-4000-8000-000000000002',
  'd0000000-0000-4000-8000-000000000003',
];
const DAY = '2027-03-10'; // Çarşamba, çalışma günü
const at = (hm) => `${DAY}T${hm}:00+03:00`;

function sql(query, input) {
  const args = [
    'exec',
    '-i',
    DB_CONTAINER,
    'psql',
    '-U',
    'postgres',
    '-At',
    '-v',
    'ON_ERROR_STOP=1',
  ];
  return execFileSync(DOCKER, input ? args : [...args, '-c', query], {
    encoding: 'utf8',
    input,
  }).trim();
}
const cleanup = () => sql(null, readFileSync(join(HERE, 'temizlik.sql'), 'utf8'));
cleanup();

async function login(email) {
  const c = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`${email} giriş yapamadı: ${error.message}`);
  return c;
}

const results = [];
let scenario = '';
function section(name) {
  scenario = name;
  console.log(`\n=== ${name}`);
}
/** expect: 'ok' | 'err' | (res) => true|string  */
async function step(name, fn, expect = 'ok') {
  let res;
  try {
    res = await fn();
  } catch (e) {
    res = { error: { message: e.message } };
  }
  const err = res?.error;
  let pass;
  let detail = err ? `hata: ${err.message}` : 'başarılı';
  if (expect === 'ok') pass = !err;
  else if (expect === 'err') pass = !!err;
  else {
    const r = expect(res);
    pass = r === true;
    if (typeof r === 'string') detail = r;
  }
  results.push({ scenario, name, pass, detail });
  console.log(`${pass ? '✅' : '❌'} ${name} — ${detail}`);
  return res;
}
const rows = (n) => (res) =>
  res.error
    ? `hata: ${res.error.message}`
    : (res.data?.length ?? 0) === n
      ? true
      : `${res.data?.length} satır (beklenen ${n})`;

const U = {};
for (const [k, email] of Object.entries({
  sahip: 'sahip.hekim@demo.test',
  hekim: 'hekim@demo.test',
  yonetici: 'yonetici@demo.test',
  resepsiyon: 'resepsiyon@demo.test',
  asistan: 'asistan@demo.test',
  muhasebe: 'muhasebe@demo.test',
  ekran: 'ekran@demo.test',
  klinik2: 'klinik2@demo.test',
  platform: 'platform@demo.test',
}))
  U[k] = await login(email);

// ---------------------------------------------------------------------------
section('1 · Yeni hasta: kayıttan ödemeye');
const p = await step('Resepsiyon yeni hasta açar', () =>
  U.resepsiyon
    .from('patients')
    .insert({ clinic_id: C1, first_name: 'ZZ Senaryo', last_name: 'Bir', phone: '05550000001' })
    .select('id')
    .single(),
);
const P1 = p.data?.id;
await step(
  'Asistan hasta açamaz',
  () =>
    U.asistan
      .from('patients')
      .insert({
        clinic_id: C1,
        first_name: 'ZZ Senaryo',
        last_name: 'Asistan',
        phone: '05550000009',
      })
      .select('id')
      .single(),
  'err',
);

await step('Resepsiyon Dr. B için 10:00 muayene randevusu verir', () =>
  U.resepsiyon
    .from('appointments')
    .insert({
      clinic_id: C1,
      patient_id: P1,
      doctor_member_id: M.B,
      chair_id: CH[0],
      starts_at: at('10:00'),
      ends_at: at('10:30'),
      visit_type: 'muayene',
    })
    .select('id')
    .single(),
);

await step(
  'Aynı hekime çakışan randevu (10:15, başka koltuk) reddedilir',
  () =>
    U.resepsiyon
      .from('appointments')
      .insert({
        clinic_id: C1,
        patient_id: P1,
        doctor_member_id: M.B,
        chair_id: CH[1],
        starts_at: at('10:15'),
        ends_at: at('10:45'),
        visit_type: 'muayene',
      })
      .select('id')
      .single(),
  'err',
);
await step(
  'Aynı koltuğa başka hekimle çakışan randevu reddedilir',
  () =>
    U.resepsiyon
      .from('appointments')
      .insert({
        clinic_id: C1,
        patient_id: P1,
        doctor_member_id: M.A,
        chair_id: CH[0],
        starts_at: at('10:00'),
        ends_at: at('10:30'),
        visit_type: 'muayene',
      })
      .select('id')
      .single(),
  'err',
);
await step(
  'Asistan randevu veremez',
  () =>
    U.asistan
      .from('appointments')
      .insert({
        clinic_id: C1,
        patient_id: P1,
        doctor_member_id: M.B,
        chair_id: CH[2],
        starts_at: at('12:00'),
        ends_at: at('12:30'),
        visit_type: 'muayene',
      })
      .select('id')
      .single(),
  'err',
);
await step(
  'Ters saatli randevu (bitiş başlangıçtan önce) reddedilir',
  () =>
    U.resepsiyon
      .from('appointments')
      .insert({
        clinic_id: C1,
        patient_id: P1,
        doctor_member_id: M.B,
        chair_id: CH[2],
        starts_at: at('15:00'),
        ends_at: at('14:30'),
        visit_type: 'muayene',
      })
      .select('id')
      .single(),
  'err',
);

// Aynı anda iki resepsiyon aynı boşluğa randevu verirse yalnızca biri kazanmalı
const race = await Promise.all(
  [U.resepsiyon, U.yonetici].map((c) =>
    c
      .from('appointments')
      .insert({
        clinic_id: C1,
        patient_id: P1,
        doctor_member_id: M.A,
        chair_id: CH[2],
        starts_at: at('11:00'),
        ends_at: at('11:30'),
        visit_type: 'kontrol',
      })
      .select('id')
      .single(),
  ),
);
await step(
  'Eşzamanlı iki randevudan yalnızca biri kaydedilir',
  async () => race,
  () => {
    const ok = race.filter((r) => !r.error).length;
    return ok === 1 ? true : `${ok} kayıt oldu`;
  },
);

const plan = await step('Dr. B tedavi planı açar', () =>
  U.hekim
    .from('treatment_plans')
    .insert({ clinic_id: C1, patient_id: P1, title: 'ZZ Senaryo planı', doctor_member_id: M.B })
    .select('id')
    .single(),
);
const PL = plan.data?.id;
const t1 = await step('Dr. B plana dolgu ekler (5.000 TL)', () =>
  U.hekim
    .from('treatments')
    .insert({
      clinic_id: C1,
      patient_id: P1,
      doctor_member_id: M.B,
      performed_on: DAY,
      procedure: 'Kompozit dolgu',
      kind: 'dolgu',
      tooth: '16',
      status: 'planlandi',
      plan_id: PL,
      amount: 500000,
    })
    .select('id')
    .single(),
);
const t2 = await step('Dr. B plana kanal ekler (3.000 TL)', () =>
  U.hekim
    .from('treatments')
    .insert({
      clinic_id: C1,
      patient_id: P1,
      doctor_member_id: M.B,
      performed_on: DAY,
      procedure: 'Kanal tedavisi',
      kind: 'kanal',
      tooth: '26',
      status: 'planlandi',
      plan_id: PL,
      amount: 300000,
    })
    .select('id')
    .single(),
);
const T1 = t1.data?.id;
const T2 = t2.data?.id;
await step(
  'Asistan tedavi ekleyemez',
  () =>
    U.asistan
      .from('treatments')
      .insert({
        clinic_id: C1,
        patient_id: P1,
        doctor_member_id: M.B,
        performed_on: DAY,
        procedure: 'X',
        kind: 'dolgu',
        status: 'planlandi',
        plan_id: PL,
        amount: 1,
      })
      .select('id')
      .single(),
  'err',
);
await step(
  'Resepsiyon indirim yapamaz',
  () =>
    U.resepsiyon.rpc('apply_plan_discount', {
      p_plan: PL,
      p_treatments: [T1],
      p_mode: 'yuzde',
      p_value: 5,
    }),
  'err',
);
await step(
  'Dr. B %30 indirim yapamaz (klinik sınırı %20)',
  () =>
    U.hekim.rpc('apply_plan_discount', {
      p_plan: PL,
      p_treatments: [T1, T2],
      p_mode: 'yuzde',
      p_value: 30,
    }),
  'err',
);
await step('Dr. B %10 indirim yapar', () =>
  U.hekim.rpc('apply_plan_discount', {
    p_plan: PL,
    p_treatments: [T1, T2],
    p_mode: 'yuzde',
    p_value: 10,
  }),
);
await step(
  'Toplamdan büyük tutar indirimi reddedilir',
  () =>
    U.hekim.rpc('apply_plan_discount', {
      p_plan: PL,
      p_treatments: [T1],
      p_mode: 'tutar',
      p_value: 999999999,
    }),
  'err',
);
await step(
  'Resepsiyon planı kilitleyemez',
  () => U.resepsiyon.rpc('lock_treatment_plan', { p_plan: PL }),
  'err',
);
await step('Dr. B planı kilitler', () => U.hekim.rpc('lock_treatment_plan', { p_plan: PL }));
await step(
  'Kilitli planda ücret değiştirilemez',
  () => U.hekim.from('treatments').update({ amount: 100 }).eq('id', T1).select('id').single(),
  'err',
);
await step(
  'Kilitli plana yeni işlem eklenemez',
  () =>
    U.hekim
      .from('treatments')
      .insert({
        clinic_id: C1,
        patient_id: P1,
        doctor_member_id: M.B,
        performed_on: DAY,
        procedure: 'Ek',
        kind: 'dolgu',
        status: 'planlandi',
        plan_id: PL,
        amount: 100,
      })
      .select('id')
      .single(),
  'err',
);
const sig = { w: 300, h: 120, d: 'M10 10 L50 50 L90 20 L120 60 L160 30' };
await step('Yönetici hastaya planı imzalatır', () =>
  U.yonetici.rpc('sign_treatment_plan', { p_plan: PL, p_signature: sig }),
);
await step(
  'Resepsiyon plan imzalatamaz (proforma ekranı da kapalı)',
  () => U.resepsiyon.rpc('sign_treatment_plan', { p_plan: PL, p_signature: sig }),
  'err',
);
await step(
  'Aynı plan ikinci kez imzalanamaz',
  () => U.yonetici.rpc('sign_treatment_plan', { p_plan: PL, p_signature: sig }),
  'err',
);
await step(
  'Boş imza reddedilir',
  () => U.sahip.rpc('sign_treatment_plan', { p_plan: PL, p_signature: { w: 1, h: 1, d: 'x' } }),
  'err',
);

await step('Dr. B imzalı planı uygulanan plan yapar', () =>
  U.hekim.rpc('set_active_treatment_plan', { p_plan: PL }),
);
await step('Dr. B imzalı plan varken seansı ek işlemle kapatır', () =>
  U.hekim.rpc('close_visit', {
    p_appointment: sql(
      `select id from appointments where patient_id='${P1}' and doctor_member_id='${M.B}' and status <> 'iptal' order by starts_at limit 1`,
    ),
    p: {
      note: { body: 'ZZ Senaryo seans', teeth: [] },
      new_treatments: [{ procedure: 'ZZ Periapikal röntgen', tooth: '36' }],
    },
  }),
);
await step(
  'Ek işlem imzalı plana değil "Ek işlemler" planına yazılır',
  async () => ({}),
  () => {
    const v = sql(
      `select p.title || '|' || (p.locked_at is null) || '|' || (select title from treatment_plans where patient_id='${P1}' and is_active) from treatments t join treatment_plans p on p.id = t.plan_id where t.procedure = 'ZZ Periapikal röntgen'`,
    );
    return v === 'Ek işlemler|true|ZZ Senaryo planı' ? true : v || 'işlem yok';
  },
);

await step('Dr. B dolguyu tamamlar', () =>
  U.hekim.from('treatments').update({ status: 'tamamlandi' }).eq('id', T1).select('id').single(),
);
await step(
  'Tamamlanınca hastaya 4.500 TL borç yazılır (%10 indirimli)',
  async () => ({}),
  () => {
    const v = sql(
      `select coalesce(sum(amount),0) from patient_charges where patient_id='${P1}' and cancelled_at is null`,
    );
    return v === '450000' ? true : `borç ${v} kuruş`;
  },
);
await step(
  'Asistan tamamlanan işlemi geri alamaz',
  () =>
    U.asistan.from('treatments').update({ status: 'planlandi' }).eq('id', T1).select('id').single(),
  'err',
);

const pay = await step('Resepsiyon 2.000 TL nakit ödeme alır', () =>
  U.resepsiyon
    .from('patient_payments')
    .insert({ clinic_id: C1, patient_id: P1, amount: 200000, method: 'nakit' })
    .select('id')
    .single(),
);
const PAY1 = pay.data?.id;
await step(
  'Negatif ödeme reddedilir',
  () =>
    U.resepsiyon
      .from('patient_payments')
      .insert({ clinic_id: C1, patient_id: P1, amount: -5000, method: 'nakit' })
      .select('id')
      .single(),
  'err',
);
await step(
  'Asistan ödeme alamaz',
  () =>
    U.asistan
      .from('patient_payments')
      .insert({ clinic_id: C1, patient_id: P1, amount: 1000, method: 'nakit' })
      .select('id')
      .single(),
  'err',
);
await step(
  'Asistan ödemeleri göremez',
  () => U.asistan.from('patient_payments').select('id').eq('patient_id', P1),
  rows(0),
);
await step(
  'Muhasebe ödemeyi görür',
  () => U.muhasebe.from('patient_payments').select('id').eq('patient_id', P1),
  rows(1),
);
await step(
  'Muhasebe borç kaydını görür',
  () => U.muhasebe.from('patient_charges').select('id').eq('patient_id', P1),
  rows(1),
);
await step(
  'Dr. B (hastanın hekimi) kendi hastasının ödemesini görür',
  () => U.hekim.from('patient_payments').select('id').eq('patient_id', P1),
  rows(1),
);
await step(
  'Hasta bakiyesi 2.500 TL kalır',
  async () => ({}),
  () => {
    const v = sql(
      `select coalesce((select sum(amount) from patient_charges where patient_id='${P1}' and cancelled_at is null),0) - coalesce((select sum(amount) from patient_payments where patient_id='${P1}' and cancelled_at is null),0)`,
    );
    return v === '250000' ? true : `bakiye ${v} kuruş`;
  },
);
await step('Sahip ödemeyi gerekçeyle iptal eder', () =>
  U.sahip
    .from('patient_payments')
    .update({ cancelled_at: new Date().toISOString(), cancel_reason: 'ZZ Senaryo yanlış kayıt' })
    .eq('id', PAY1)
    .select('id')
    .single(),
);
await step(
  'İptal edilen ödeme bakiyeye sayılmaz (4.500 TL)',
  async () => ({}),
  () => {
    const v = sql(
      `select coalesce((select sum(amount) from patient_charges where patient_id='${P1}' and cancelled_at is null),0) - coalesce((select sum(amount) from patient_payments where patient_id='${P1}' and cancelled_at is null),0)`,
    );
    return v === '450000' ? true : `bakiye ${v} kuruş`;
  },
);
await step('Ödeme kartla yeniden alınır', () =>
  U.resepsiyon
    .from('patient_payments')
    .insert({ clinic_id: C1, patient_id: P1, amount: 200000, method: 'kredi_karti' })
    .select('id')
    .single(),
);
await step(
  'Muhasebe hastanın sağlık bilgisini göremez',
  () => U.muhasebe.from('patient_medical').select('*').eq('patient_id', P1),
  rows(0),
);
await step(
  'Resepsiyon ödemeyi iptal edemez (odeme.iptal yok)',
  async () => {
    const id = sql(
      `select id from patient_payments where patient_id='${P1}' and cancelled_at is null limit 1`,
    );
    const r = await U.resepsiyon
      .from('patient_payments')
      .update({ cancelled_at: new Date().toISOString(), cancel_reason: 'deneme' })
      .eq('id', id)
      .select('id');
    return r.error ? r : { error: r.data?.length ? null : { message: 'güncellenmedi' } };
  },
  'err',
);
await step(
  'Kimse ödemeyi silemez (sahip dahil)',
  async () => {
    const r = await U.sahip.from('patient_payments').delete().eq('id', PAY1).select('id');
    return r.error ? r : { error: (r.data?.length ?? 0) > 0 ? null : { message: 'silinmedi' } };
  },
  'err',
);
await step('Kalan 2.500 TL için 2 taksitli ödeme planı', () =>
  U.resepsiyon.rpc('create_payment_plan', {
    p_patient: P1,
    p_title: 'ZZ taksit',
    p_note: null,
    p_installments: [
      { due_date: '2027-04-10', amount: 125000 },
      { due_date: '2027-05-10', amount: 125000 },
    ],
  }),
);
const extraPlan = (title, amount) => () =>
  U.resepsiyon.rpc('create_payment_plan', {
    p_patient: P1,
    p_title: title,
    p_note: null,
    p_installments: [{ due_date: '2027-06-10', amount }],
  });
await step('Borçtan çok fazla taksit planı reddedilir', extraPlan('ZZ fazla', 99900000), 'err');
await step(
  'Henüz yapılmamış kanal tedavisi (%10 indirimli 2.700 TL) için taksit planı açılabilir',
  extraPlan('ZZ kanal taksiti', 270000),
);
await step('Sınır dolunca 1 TL bile fazla plan açılamaz', extraPlan('ZZ fazla 2', 100), 'err');
await step(
  'Sıfır tutarlı taksit reddedilir',
  () =>
    U.resepsiyon.rpc('create_payment_plan', {
      p_patient: P1,
      p_title: 'ZZ hatalı',
      p_note: null,
      p_installments: [{ due_date: '2027-04-10', amount: 0 }],
    }),
  'err',
);

// ---------------------------------------------------------------------------
section('2 · Klinikler arası ve rol dışı erişim');
await step(
  'Başka kliniğin sahibi bu hastayı göremez',
  () => U.klinik2.from('patients').select('id').eq('id', P1),
  rows(0),
);
await step(
  'Başka kliniğin sahibi bu kliniğe hasta ekleyemez',
  () =>
    U.klinik2
      .from('patients')
      .insert({
        clinic_id: C1,
        first_name: 'ZZ Senaryo',
        last_name: 'Sizinti',
        phone: '05550000002',
      })
      .select('id')
      .single(),
  'err',
);
await step(
  'Başka kliniğin sahibi bu kliniğin randevularını göremez',
  () => U.klinik2.from('appointments').select('id').eq('clinic_id', C1).limit(5),
  rows(0),
);
await step(
  'Platform yöneticisi hasta verisi göremez',
  () => U.platform.from('patients').select('id').limit(5),
  rows(0),
);
await step(
  'Platform yöneticisi ödeme göremez',
  () => U.platform.from('patient_payments').select('id').limit(5),
  rows(0),
);
await step(
  'Mesai ekranı (tablet) hasta listesini göremez',
  () => U.ekran.from('patients').select('id').limit(5),
  rows(0),
);
await step(
  'Mesai ekranı randevu göremez',
  () => U.ekran.from('appointments').select('id').limit(5),
  rows(0),
);
await step(
  'Klinik kullanıcısı panel listesini çağıramaz',
  () => U.sahip.rpc('platform_clinics'),
  'err',
);
await step(
  'Klinik kullanıcısı paket fiyatı değiştiremez',
  () =>
    U.sahip.rpc('platform_save_plan', {
      p_code: 'baslangic',
      p_name: 'Hack',
      p_tagline: null,
      p_monthly: 1,
      p_yearly: 1,
      p_extra_monthly: null,
      p_extra_yearly: null,
      p_included: 1,
      p_max: 1,
      p_staff_per_doctor: 99,
      p_storage_gb: 10,
      p_on_sale: true,
    }),
  'err',
);
await step(
  'Klinik kullanıcısı abonelik tablosunu doğrudan okuyamaz',
  () => U.sahip.from('clinic_subscriptions').select('*'),
  (r) => (r.error || (r.data?.length ?? 0) === 0 ? true : r.data.length + ' satır'),
);
await step(
  'Klinik kullanıcısı kendi aboneliğini doğrudan değiştiremez',
  async () => {
    const r = await U.sahip
      .from('clinic_subscriptions')
      .update({ doctor_seats: 50 })
      .eq('clinic_id', C1)
      .select('clinic_id');
    return r.error ? r : { error: r.data?.length ? null : { message: 'güncellenmedi' } };
  },
  'err',
);

// ---------------------------------------------------------------------------
section('3 · Yetki yükseltme denemeleri');
await step(
  'Resepsiyon kendine hekim rolü veremez',
  () =>
    U.resepsiyon
      .from('member_roles')
      .insert({ clinic_id: C1, member_id: M.resepsiyon, role: 'hekim' }),
  'err',
);
await step(
  'Resepsiyon kendine yönetici rolü veremez',
  () =>
    U.resepsiyon
      .from('member_roles')
      .insert({ clinic_id: C1, member_id: M.resepsiyon, role: 'yonetici' }),
  'err',
);
await step(
  'Yönetici kendine sahip rolü veremez',
  () =>
    U.yonetici.from('member_roles').insert({ clinic_id: C1, member_id: M.yonetici, role: 'sahip' }),
  'err',
);
await step(
  'Yönetici birine hekim rolü veremez (yalnızca sahip)',
  () =>
    U.yonetici.from('member_roles').insert({ clinic_id: C1, member_id: M.asistan, role: 'hekim' }),
  'err',
);
await step(
  'Yönetici sahibi pasife alamaz',
  async () => {
    const r = await U.yonetici
      .from('clinic_members')
      .update({ status: 'pasif' })
      .eq('id', M.A)
      .select('id');
    return r.error ? r : { error: r.data?.length ? null : { message: 'güncellenmedi' } };
  },
  'err',
);
await step(
  'Tek sahip kendi sahip rolünü bırakamaz',
  async () => {
    const r = await U.sahip
      .from('member_roles')
      .delete()
      .eq('member_id', M.A)
      .eq('role', 'sahip')
      .select('member_id');
    return r.error ? r : { error: r.data?.length ? null : { message: 'silinmedi' } };
  },
  'err',
);
await step(
  'Hekim başkasının üyeliğini değiştiremez',
  async () => {
    const r = await U.hekim
      .from('clinic_members')
      .update({ display_name: 'Hacklendi' })
      .eq('id', M.asistan)
      .select('id');
    return r.error ? r : { error: r.data?.length ? null : { message: 'güncellenmedi' } };
  },
  'err',
);
await step(
  'Hekim başkası adına izin isteyemez',
  () =>
    U.hekim.rpc('request_leave', {
      p_clinic: C1,
      p_member: M.asistan,
      p_first: '2027-03-15',
      p_last: '2027-03-15',
      p_half: null,
      p_starts: null,
      p_ends: null,
      p_reason: 'yillik',
      p_note: null,
    }),
  'err',
);
await step(
  'Resepsiyon başka kliniğe davet ön kontrolünden geçemez',
  () => U.resepsiyon.rpc('invite_precheck', { p_clinic: C1, p_roles: ['asistan'] }),
  'err',
);
await step('Yönetici asistan daveti ön kontrolünden geçer', () =>
  U.yonetici.rpc('invite_precheck', { p_clinic: C1, p_roles: ['asistan'] }),
);
await step(
  'Davetle sahip rolü verilemez',
  () => U.sahip.rpc('invite_precheck', { p_clinic: C1, p_roles: ['sahip'] }),
  'err',
);

// ---------------------------------------------------------------------------
section('4 · İzin ve randevu çakışması');
const lv = await step('Dr. B 10 Mart için izin ister (o gün randevusu var)', () =>
  U.hekim.rpc('request_leave', {
    p_clinic: C1,
    p_member: M.B,
    p_first: DAY,
    p_last: DAY,
    p_half: null,
    p_starts: null,
    p_ends: null,
    p_reason: 'mazeret',
    p_note: 'ZZ Senaryo',
  }),
);
const LV =
  lv.data ??
  sql(
    `select id from staff_leaves where member_id='${M.B}' and first_day='${DAY}' and note='ZZ Senaryo' limit 1`,
  );
await step(
  'Dr. B kendi iznini onaylayamaz',
  () => U.hekim.rpc('decide_leave', { p_leave: LV, p_approve: true, p_note: null }),
  'err',
);
await step('Sahip izni onaylar', () =>
  U.sahip.rpc('decide_leave', { p_leave: LV, p_approve: true, p_note: 'ZZ' }),
);
await step(
  'İzinli güne Dr. B için yeni randevu verilemez',
  () =>
    U.resepsiyon
      .from('appointments')
      .insert({
        clinic_id: C1,
        patient_id: P1,
        doctor_member_id: M.B,
        chair_id: CH[1],
        starts_at: at('14:00'),
        ends_at: at('14:30'),
        visit_type: 'kontrol',
      })
      .select('id')
      .single(),
  'err',
);

// ---------------------------------------------------------------------------
section('5 · Laboratuvar işi');
const LAB = '9a970b86-4a22-4c99-b2e0-ce4e38857ceb';
const lj = await step('Dr. B laboratuvara kron gönderir', () =>
  U.hekim.rpc('create_lab_job', {
    p_clinic: C1,
    p_patient: P1,
    p_treatment: T2,
    p_lab: LAB,
    p_lab_name: null,
    p_work: 'ZZ Zirkonyum kron',
    p_tooth: '26',
    p_shade: 'A2',
    p_doctor: M.B,
    p_sent_on: '2027-03-10',
    p_due_on: '2027-03-17',
    p_note: null,
  }),
);
const LJ = lj.data ?? sql(`select id from lab_jobs where patient_id='${P1}' limit 1`);
await step(
  'Geçersiz durum reddedilir',
  () =>
    U.asistan.rpc('set_lab_job_status', {
      p_job: LJ,
      p_status: 'ucuyor',
      p_due_on: null,
      p_note: null,
    }),
  'err',
);
await step('Asistan işi "hazır" yapar', () =>
  U.asistan.rpc('set_lab_job_status', {
    p_job: LJ,
    p_status: 'hazir',
    p_due_on: null,
    p_note: null,
  }),
);
await step(
  'Muhasebe lab durumunu değiştiremez',
  () =>
    U.muhasebe.rpc('set_lab_job_status', {
      p_job: LJ,
      p_status: 'takildi',
      p_due_on: null,
      p_note: null,
    }),
  'err',
);
await step(
  'Başka klinik lab işini göremez',
  () => U.klinik2.from('lab_jobs').select('id').eq('id', LJ),
  rows(0),
);

// ---------------------------------------------------------------------------
section('6 · Paket sınırı ve hesap durumu');
sql(`update clinic_subscriptions set doctor_seats = 3 where clinic_id='${C1}'`);
let raceFails = [];
for (let i = 0; i < 5; i++) {
  const seatRace = await Promise.all([
    U.sahip.from('member_roles').insert({ clinic_id: C1, member_id: M.asistan, role: 'hekim' }),
    U.sahip.from('member_roles').insert({ clinic_id: C1, member_id: M.resepsiyon, role: 'hekim' }),
  ]);
  const ok = seatRace.filter((r) => !r.error).length;
  if (ok !== 1) raceFails.push(`${i + 1}. denemede ${ok} rol`);
  sql(
    `set session_replication_role = replica; delete from member_roles where role='hekim' and member_id in ('${M.asistan}','${M.resepsiyon}')`,
  );
}
await step(
  'Son hekim hakkı için eşzamanlı iki rol (5 kez): her seferinde yalnızca biri geçer',
  async () => ({}),
  () => (raceFails.length ? raceFails.join(', ') : true),
);
await step(
  'Sınır doluyken hekim rolü verilemez',
  async () => {
    await U.sahip
      .from('member_roles')
      .insert({ clinic_id: C1, member_id: M.asistan, role: 'hekim' });
    const r = await U.sahip
      .from('member_roles')
      .insert({ clinic_id: C1, member_id: M.resepsiyon, role: 'hekim' });
    sql(
      `set session_replication_role = replica; delete from member_roles where role='hekim' and member_id in ('${M.asistan}','${M.resepsiyon}')`,
    );
    return r;
  },
  'err',
);
await step(
  'Pasif hekim yeniden aktif edilirken sınır denetlenir',
  async () => {
    sql(
      `update clinic_subscriptions set doctor_seats = 1, doctor_limit_override = null where clinic_id='${C1}'`,
    );
    sql(`update clinic_members set status='pasif' where id='${M.B}'`);
    const r = await U.sahip
      .from('clinic_members')
      .update({ status: 'aktif' })
      .eq('id', M.B)
      .select('id');
    sql(
      `update clinic_members set status='aktif' where id='${M.B}'; update clinic_subscriptions set doctor_seats = 3 where clinic_id='${C1}'`,
    );
    return r.error ? r : { error: r.data?.length ? null : { message: 'güncellenmedi' } };
  },
  'err',
);

sql(`update clinic_subscriptions set status='salt_okunur' where clinic_id='${C1}'`);
await step(
  'Salt okunurda resepsiyon hasta açamaz',
  () =>
    U.resepsiyon
      .from('patients')
      .insert({
        clinic_id: C1,
        first_name: 'ZZ Senaryo',
        last_name: 'SaltOkunur',
        phone: '05550000003',
      })
      .select('id')
      .single(),
  'err',
);
await step(
  'Salt okunurda randevu verilemez',
  () =>
    U.resepsiyon
      .from('appointments')
      .insert({
        clinic_id: C1,
        patient_id: P1,
        doctor_member_id: M.A,
        chair_id: CH[1],
        starts_at: at('16:00'),
        ends_at: at('16:30'),
        visit_type: 'kontrol',
      })
      .select('id')
      .single(),
  'err',
);
await step(
  'Salt okunurda ödeme alınamaz',
  () =>
    U.resepsiyon
      .from('patient_payments')
      .insert({ clinic_id: C1, patient_id: P1, amount: 1000, method: 'nakit' })
      .select('id')
      .single(),
  'err',
);
await step(
  'Salt okunurda hekim tedaviyi tamamlayamaz',
  async () => {
    const r = await U.hekim
      .from('treatments')
      .update({ status: 'tamamlandi' })
      .eq('id', T2)
      .select('id');
    return r.error ? r : { error: r.data?.length ? null : { message: 'güncellenmedi' } };
  },
  'err',
);
await step(
  'Salt okunurda kayıtlar okunur (hasta)',
  () => U.resepsiyon.from('patients').select('id').eq('id', P1),
  rows(1),
);
await step(
  'Salt okunurda hekim tedavileri görür',
  () => U.hekim.from('treatments').select('id').eq('plan_id', PL),
  rows(2),
);
await step(
  'Salt okunurda resepsiyon yükseltme isteyemez',
  () => U.resepsiyon.rpc('request_upgrade', { p_clinic: C1, p_kind: 'paket', p_message: 'ZZ' }),
  'err',
);
await step('Salt okunurda yönetici yükseltme isteyebilir', () =>
  U.yonetici.rpc('request_upgrade', { p_clinic: C1, p_kind: 'paket', p_message: 'ZZ Senaryo' }),
);
await step(
  'Aynı konuda ikinci talep reddedilir',
  () =>
    U.sahip.rpc('request_upgrade', { p_clinic: C1, p_kind: 'paket', p_message: 'ZZ Senaryo 2' }),
  'err',
);
sql(`update clinic_subscriptions set status='aktif' where clinic_id='${C1}'`);

sql(`update clinics set suspended_at = now(), suspended_note='ZZ Senaryo' where id='${C1}'`);
await step(
  'Durdurulan klinikte sahip hasta göremez',
  () => U.sahip.from('patients').select('id').limit(3),
  rows(0),
);
await step(
  'Durdurulan klinikte hesap durumu "durduruldu" döner',
  () => U.sahip.rpc('account_status'),
  (r) =>
    r.error
      ? r.error.message
      : (r.data?.suspended ?? []).length === 1
        ? true
        : JSON.stringify(r.data),
);
sql(`update clinics set suspended_at = null, suspended_note = null where id='${C1}'`);
await step(
  'Yeniden açılınca veriler geri gelir',
  () => U.sahip.from('patients').select('id').eq('id', P1),
  rows(1),
);

// ---------------------------------------------------------------------------
section('7 · Kasa');
const today = sql(`select (now() at time zone 'Europe/Istanbul')::date`);
await step(
  'Hekim kasa kapatamaz',
  () => U.hekim.rpc('close_cash_day', { p_clinic: C1, p_day: today, p_counted: 0, p_note: 'ZZ' }),
  'err',
);
const cashBefore = sql(
  `select count(*) from cash_closings where clinic_id='${C1}' and day='${today}'`,
);
if (cashBefore === '0') {
  const cashPay = await step('Resepsiyon kapanıştan önce 100 TL nakit alır', () =>
    U.resepsiyon
      .from('patient_payments')
      .insert({ clinic_id: C1, patient_id: P1, amount: 10000, method: 'nakit', paid_on: today })
      .select('id')
      .single(),
  );
  await step('Resepsiyon günü kapatır', () =>
    U.resepsiyon.rpc('close_cash_day', {
      p_clinic: C1,
      p_day: today,
      p_counted: 0,
      p_note: 'ZZ Senaryo',
    }),
  );
  await step(
    'Aynı gün ikinci kez kapatılamaz',
    () =>
      U.resepsiyon.rpc('close_cash_day', {
        p_clinic: C1,
        p_day: today,
        p_counted: 0,
        p_note: 'ZZ Senaryo',
      }),
    'err',
  );
  const pay = (who, method) => () =>
    U[who]
      .from('patient_payments')
      .insert({ clinic_id: C1, patient_id: P1, amount: 1000, method, paid_on: today })
      .select('id')
      .single();
  await step('Kapanan güne nakit ödeme yazılamaz', pay('resepsiyon', 'nakit'), 'err');
  await step('Kapanan güne kartla ödeme yazılabilir', pay('resepsiyon', 'kredi_karti'));
  await step(
    'Kapanan günün nakit ödemesi iptal edilemez',
    () =>
      U.sahip
        .from('patient_payments')
        .update({ cancelled_at: new Date().toISOString(), cancel_reason: 'ZZ Senaryo' })
        .eq('id', cashPay.data?.id)
        .select('id')
        .single(),
    'err',
  );
  await step('Kapanan günün ödemesine fatura işaretlenebilir', () =>
    U.muhasebe.rpc('mark_payment_invoiced', {
      p_payment: cashPay.data?.id,
      p_invoice_no: 'ZZ-0001',
    }),
  );
  await step(
    'Resepsiyon kasayı yeniden açamaz',
    () => U.resepsiyon.rpc('reopen_cash_day', { p_clinic: C1, p_day: today, p_reason: 'ZZ' }),
    'err',
  );
  await step(
    'Gerekçesiz yeniden açılamaz',
    () => U.yonetici.rpc('reopen_cash_day', { p_clinic: C1, p_day: today, p_reason: ' ' }),
    'err',
  );
  await step('Yönetici kasayı gerekçeyle yeniden açar', () =>
    U.yonetici.rpc('reopen_cash_day', {
      p_clinic: C1,
      p_day: today,
      p_reason: 'ZZ Senaryo geç gelen hasta',
    }),
  );
  await step('Yeniden açılınca nakit ödeme yazılabilir', pay('resepsiyon', 'nakit'));
  await step('Kasa yeniden sayılıp kapatılır', () =>
    U.resepsiyon.rpc('close_cash_day', {
      p_clinic: C1,
      p_day: today,
      p_counted: 0,
      p_note: 'ZZ Senaryo',
    }),
  );
  await step(
    'Kapanış geçmişi saklanır (1 yeniden açılan, 1 geçerli)',
    async () => ({}),
    () => {
      const v = sql(
        `select count(*) filter (where reopened_at is not null) || '/' || count(*) filter (where reopened_at is null) from cash_closings where clinic_id='${C1}' and day='${today}'`,
      );
      return v === '1/1' ? true : v;
    },
  );
}

// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.pass);
console.log(
  `\nTOPLAM ${results.length} adım · ${results.length - failed.length} geçti · ${failed.length} kaldı`,
);
for (const f of failed) console.log(`  ❌ [${f.scenario}] ${f.name} — ${f.detail}`);
cleanup();
console.log('Test verisi temizlendi.');
process.exit(failed.length ? 1 : 0);
