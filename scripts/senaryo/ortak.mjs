/**
 * Senaryo testlerinin ortak yardımcıları: yerel Supabase bağlantısı, demo girişleri,
 * veritabanı komutu (docker exec psql), adım/sonuç kaydı ve özet.
 */
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const env = Object.fromEntries(
  read('.env.local')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
export const URL = env.EXPO_PUBLIC_SUPABASE_URL;
export const KEY = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
// Yerel demo şifresi seed.sql'den okunur (yalnızca yerel test hesapları)
export const PASSWORD = read('supabase/seed.sql').match(/v_password text := '([^']+)'/)[1];
const DB_CONTAINER = `supabase_db_${read('supabase/config.toml').match(/^project_id = "([^"]+)"/m)[1]}`;
const DOCKER = process.env.DOCKER_BIN ?? 'docker';
// Mailpit (yerel e-posta kutusu): config.toml [local_smtp] portu
export const MAILPIT = `http://127.0.0.1:${read('supabase/config.toml').match(/\[local_smtp\][^[]*?\nport = (\d+)/)[1]}`;

export const C1 = 'c0000000-0000-4000-8000-000000000001';
export const C2 = 'c0000000-0000-4000-8000-000000000002';
export const M = {
  A: 'b0000000-0000-4000-8000-000000000001', // Dr. Demo A (sahip + hekim)
  B: 'b0000000-0000-4000-8000-000000000002', // Dr. Demo B (hekim)
  yonetici: 'b0000000-0000-4000-8000-000000000003',
  resepsiyon: 'b0000000-0000-4000-8000-000000000004',
  asistan: 'b0000000-0000-4000-8000-000000000005',
  muhasebe: 'b0000000-0000-4000-8000-000000000007',
};

export function sql(query, input) {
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
export const sqlFile = (name) => sql(null, readFileSync(join(HERE, name), 'utf8'));

export const anonClient = () =>
  createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

export async function login(email, password = PASSWORD) {
  const c = anonClient();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`${email} giriş yapamadı: ${error.message}`);
  return c;
}

export async function loginAll() {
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
  return U;
}

const results = [];
let scenario = '';
export function section(name) {
  scenario = name;
  console.log(`\n=== ${name}`);
}
/** expect: 'ok' | 'err' | (res) => true|string  */
export async function step(name, fn, expect = 'ok') {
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
/** Sonucun kendisi önemli değil; yalnızca check() doğrulanır */
export const check = (name, fn) => step(name, async () => ({}), fn);
export const rows = (n) => (res) =>
  res.error
    ? `hata: ${res.error.message}`
    : (res.data?.length ?? 0) === n
      ? true
      : `${res.data?.length} satır (beklenen ${n})`;

/** Özet yazar, temizliği çalıştırır ve kalan adım varsa hata koduyla çıkar */
export function finish(cleanup) {
  const failed = results.filter((r) => !r.pass);
  console.log(
    `\nTOPLAM ${results.length} adım · ${results.length - failed.length} geçti · ${failed.length} kaldı`,
  );
  for (const f of failed) console.log(`  ❌ [${f.scenario}] ${f.name} — ${f.detail}`);
  cleanup?.();
  console.log('Test verisi temizlendi.');
  process.exit(failed.length ? 1 : 0);
}
